// The Workspace panel's first page (Koan's pick 2026-12-25: version 3 of the sidebar mockup, the Deck). The chat's
// state as cards: what is used (a ring per account limit and per model's context, then the folder, the permission
// mode and the changed files as chips), a card for each agent at work, the agents that have ended, the changed files,
// and the plan, the saved outputs and the commands still running. The panel's rail (workspace-panel.tsx) opens the
// tools; a card's heading opens the tool that holds all of it. The agents are the list the pills read, the rings are
// the usage panel's own figures and the plan's steps are the reply checklist's: nothing here keeps a second copy of
// the chat's state.
import React,{useEffect,useMemo,useRef,useState} from 'react';
import type {ChatActivity} from './activity';
import {agentState,stateWords,toolsByTurn} from './agent-facts';
import {elapsed} from './agent-pills';
import {AgentCard,AgentMark,agentName} from './agent-view';
import {permissionModes} from './chat-chrome';
import type {ChatFile} from './chat-files';
import {ChatFilesDialog,previewable,size as fileSize} from './chat-files-panel';
import {ContextDialog} from './context-dialog';
import {Chip,Icon,Spinner,fileIcon} from './kit';
import {agentModelLabel,modelEfforts,modelLabel,providerFor} from './models';
import type {WorkspaceView} from './pane-layout';
import type {Snapshot} from './types';
import {modelUsage,usageModels,windowLabel} from './usage';
import {compact,shortReset} from './usage-panel';
// Styles: workspace.css (.dk-*), agent-view.css (the agent's card).

type Call=(method:string,args?:any)=>Promise<any>;
const busy=new Set(['queued','running','waiting','stopping']),live=new Set(['running','checking','stopping']);
const planWords:Record<string,string>={pending:'Waiting for review',once:'Approved',deny:'Declined',expired:'Expired'};
const provider=(model:string)=>{try{return providerFor(model);}catch{return '';}};

function Card({id,title,count,end,wide,children}:{id:string;title:string;count?:React.ReactNode;end?:React.ReactNode;wide?:boolean;children:React.ReactNode}){
 return <section className={'dk-card'+(wide?' wide':'')} data-section={id} aria-label={title}><h3>{title}{count!==undefined&&count!==''&&count!==0&&<span>{count}</span>}{end}</h3>{children}</section>;
}
/** How much of something is used, as a ring with its figure inside. `percent` is null while it is not reported. */
function Ring({percent,label,title,line,tone}:{percent:number|null;label:string;title:string;line:string;tone?:'warning'|'exhausted'}){
 const shown=percent==null?null:Math.max(0,Math.min(100,Math.round(percent)));
 return <div className={'dk-gauge'+(tone?' '+tone:'')}><span className="dk-ring" role="img" aria-label={label+(shown==null?': not reported yet':': '+shown+'% used')} style={{'--p':shown||0} as React.CSSProperties}><b>{shown==null?'–':shown+'%'}</b></span><span><span title={title}>{title}</span><small title={line}>{line}</small></span></div>;
}

export function WorkspaceHome({state,chatId,root,directory,git,changes,activity,call,open,openAgent,openAgents,openSettings,focus}:{state:Snapshot;chatId:string;root:string|null;directory:string;git:{branch?:string|null}|null;changes:{files:{status:string;path:string}[]}|null;activity:ChatActivity;call:Call;
 /** Opens one of the panel's tools in place of this page. */open:(view:WorkspaceView)=>void;
 /** Opens an agent in the panel, and the page of every agent. */openAgent:(id:string)=>void;openAgents:()=>void;
 /** Opens Settings › Subscriptions; a chat in its own window has no Settings and leaves it out. */openSettings?:()=>void;
 /** The title bar's Plan or Tasks button: the Plan card is brought into view. */focus?:WorkspaceView}){
 const chat=state.chats.find(row=>row.id===chatId)||state.jobChats?.find(row=>row.id===chatId),project=state.projects.find(row=>row.id===chat?.projectId);
 const turns=useMemo(()=>state.turns.filter(turn=>turn.chatId===chatId),[state.turns,chatId]),working=turns.some(turn=>busy.has(turn.status));
 // The chat's models are the ones in its model row: its pool, or its one model before it has a pool. A model that
 // has answered here and has since left the row keeps its ring while it still reports a window.
 const models=usageModels([],[...new Set([...(chat?.pool||[]),...(chat?.lockedModel?[chat.lockedModel]:chat?.selectedModels?.length?chat.selectedModels:chat?.model?[chat.model]:[])])]);
 const measured=usageModels(turns,models,chat?.summarizationUsage).map(model=>({model,used:modelUsage(turns,model,chat?.summarizationUsage).context})).filter(row=>row.used||models.includes(row.model));
 const agents=activity.agents.filter(turn=>busy.has(turn.status)).sort((a,b)=>a.created-b.created),ids=agents.map(turn=>turn.id).join(' '),tools=useMemo(()=>toolsByTurn(state.tools,ids?ids.split(' '):[]),[state.tools,ids]);
 const finished=activity.agents.filter(turn=>!busy.has(turn.status)).sort((a,b)=>(b.finished||b.created)-(a.finished||a.created));
 // Commands still running in this chat, its side jobs and its agents. An agent's own row is left out: it is the agent.
 const owners=new Set([chatId,...activity.agents.map(turn=>turn.chatId),...[...state.chats,...state.jobChats||[]].filter(row=>row.parentChatId===chatId).map(row=>row.id)]),agentTasks=new Set(activity.agents.map(turn=>turn.chatId+'\n'+turn.automatic?.taskId));
 const commands=(state.background||[]).filter(row=>owners.has(row.chatId)&&live.has(row.status)&&!(row.engine==='claude'&&agentTasks.has(row.chatId+'\n'+row.processId)));
 const [now,setNow]=useState(Date.now()),[files,setFiles]=useState<ChatFile[]>([]),[dialog,setDialog]=useState<string|null>(null),[context,setContext]=useState(false),[error,setError]=useState('');
 // The timer redraws the running times; a row that has just appeared reads the clock itself, never an older tick.
 const body=useRef<HTMLDivElement>(null),moving=agents.length+commands.length>0,clock=Math.max(now,Date.now());
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),moving?5000:30000);return()=>clearInterval(timer);},[moving]);
 // Saved outputs are read when the chat changes and when a reply starts or ends: that is when a new one appears.
 useEffect(()=>{let current=true;if(!chatId){setFiles([]);return;}void call('chatFiles',{chatId}).then(rows=>{if(current)setFiles(rows);}).catch(()=>{});return()=>{current=false;};},[chatId,working]);
 useEffect(()=>{if(focus==='plan'||focus==='tasks')body.current?.querySelector('[data-section="plan"]')?.scrollIntoView({block:'nearest'});},[focus]);
 const run=(method:string,args:any)=>{setError('');void call(method,args).catch(problem=>setError(String(problem).replace(/^Error invoking remote method 'app': (?:Error: )?/,'')));};
 const link=(label:string,action:()=>void,title?:string,target?:string)=><button type="button" title={title} data-open={target} onClick={action}>{label}</button>;
 const effort=(model:string)=>{const level=chat?.efforts?.[model]||(model==='deepseek-flash'?chat?.effort:'high')||'high';return modelEfforts(model)[level]||(level==='xhigh'?'Extra high':level[0].toUpperCase()+level.slice(1));};
 const folder=root?[root,directory].filter(Boolean).join(root.includes('\\')?'\\':'/'):'',changed=changes?.files||[],remote=state.remote;
 // The limits of the accounts this chat's models run on, as the usage panel shows them.
 const accounts=([['Claude Code',state.claude,'claude-code'],['OpenAI',state.codex,'openai-codex']] as const).filter(([,connection,id])=>connection?.windows?.length&&models.some(model=>provider(model)===id));
 const own=(activity.tasks.find(row=>row.owner===chatId)?.items||[]).filter(item=>item.status!=='cancelled'),done=own.filter(item=>item.status==='completed').length,plan=activity.plans.at(-1);
 const outputs=files.filter(file=>file.kind==='output').sort((a,b)=>b.created-a.created);
 return <div className="dk-scroll" ref={body}>
  <Card id="used" title="Used" end={<>{chat&&!chat.parentChatId&&!chat.sideSourceId&&link('Manage',()=>setContext(true),'Review and shorten this chat\'s history')}{openSettings&&link('All subscriptions ›',openSettings,'Opens Settings › Subscriptions')}</>}>
   <div className="dk-gauges">
    {accounts.flatMap(([name,connection])=>connection!.windows!.map((window,index)=>{const label=windowLabel(window.label,window.durationSeconds),spent=window.usedPercent,reset=shortReset(window.resetAt,now);
     return <Ring key={name+index} percent={spent??null} label={name+' '+label} title={accounts.length>1?name+' · '+label:label} line={spent==null?'Unavailable':Math.max(0,Math.round(100-spent))+'% left'+(reset?' · '+reset:'')} tone={spent!=null&&spent>=100?'exhausted':spent!=null&&spent>=80?'warning':undefined}/>;}))}
    {measured.map(({model,used})=>{const label=modelLabel(model,state.claude?.models),share=used?used.used/used.max*100:null;
     return <Ring key={model} percent={share} label={label+' context'} title={label} line={(used?(used.estimated?'≈ ':'')+compact(used.used)+' / '+compact(used.max):'Not reported yet')+' · '+effort(model)} tone={share!=null&&share>=95?'exhausted':share!=null&&share>=80?'warning':undefined}/>;})}
   </div>
   {!measured.length&&!accounts.length&&<p>Pick a model to see its context.</p>}
   <div className="dk-chips">
    {folder?<button type="button" className="kit-chip" title={folder} data-open="files" onClick={()=>open('files')}><Icon name="folder"/><span>{folder}</span></button>:<Chip><Icon name="folder"/><span>No working folder</span></Chip>}
    {project&&<Chip title="Permission mode"><Icon name="shield"/><span>{permissionModes[project.mode]||project.mode}</span></Chip>}
    {changed.length>0&&<button type="button" className="kit-chip" title="Opens Changes" data-open="changes" onClick={()=>open('changes')}><Icon name="changes"/><span>{changed.length} changed</span></button>}
    {remote?.enabled&&<Chip title="Telegram remote"><Icon name="phone"/><span>Telegram {remote.paused?'paused':remote.status==='running'?'on':remote.status==='starting'?'starting':remote.status==='failed'?'failed':'off'}</span></Chip>}
   </div>
  </Card>
  {agents.map(turn=><AgentCard key={turn.id} state={state} turn={turn} own={tools.get(turn.id)||[]} now={clock} open={openAgent} call={call}/>)}
  {finished.length>0&&<Card id="finished" title="Finished" count={finished.length} end={link('All agents ›',openAgents,'Every agent of this chat, on one time line')}>
   <ul className="dk-files">{finished.slice(0,5).map(turn=>{const kind=agentState(turn),model=turn.automatic?.resolvedModel||turn.model;
    return <li key={turn.id}><AgentMark state={kind}/><button type="button" className="ws-name" title="Open this agent" onClick={()=>openAgent(turn.id)}>{agentName(turn)}</button><small title={model}>{agentModelLabel(model,state.claude?.models)} · {kind==='done'?elapsed(turn.created,turn.finished||turn.created):stateWords[kind].toLowerCase()}</small></li>;})}
    {finished.length>5&&<li><button type="button" className="ws-name more" onClick={openAgents}>{finished.length-5} more</button></li>}</ul>
  </Card>}
  <Card id="changes" title="Changes" count={changed.length} end={changed.length>0&&link('Review ›',()=>open('changes'),'Opens Changes','changes')}>
   {changed.length?<ul className="dk-files">{changed.slice(0,8).map(item=><li key={item.path}><code>{item.status.replace(/ /g,'')}</code><button type="button" className="ws-name mono" title={item.path} data-open="changes" onClick={()=>open('changes')}>{item.path}</button></li>)}
    {changed.length>8&&<li><button type="button" className="ws-name more" onClick={()=>open('changes')}>{changed.length-8} more</button></li>}</ul>:<p>No changes</p>}
  </Card>
  <div className="dk-two">
   <Card id="plan" title="Plan" count={own.length?done+' of '+own.length:''} wide={!!plan||own.length>0} end={(activity.tasks.length>0||activity.agents.length>0)&&link('Tasks ›',()=>open('tasks'),'Every task list and agent of this chat','tasks')}>
    {(plan||own.length>0)&&<ul className="dk-files">
     {plan&&<li><span className="ws-mark"><Icon name="plan"/></span><button type="button" className="ws-name" data-open="plan" title="Opens the plan" onClick={()=>open('plan')}>Plan</button><small>{planWords[plan.approval.status]||plan.approval.status}</small></li>}
     {own.map((item,index)=><li key={item.id+':'+index} className={item.status==='completed'?'done':undefined}>{item.status==='completed'?<span className="ws-mark done" role="img" aria-label="Done">✓</span>:item.status==='in_progress'?<span className="ws-mark"><Spinner label="In progress"/></span>:<span className="ws-mark todo" role="img" aria-label="To do">○</span>}<span className="dk-step" title={item.content}>{item.content}</span></li>)}</ul>}
    {!plan&&!own.length&&<p>No plan yet</p>}
   </Card>
   <Card id="outputs" title="Outputs" count={outputs.length} wide={outputs.length>0}>
    {outputs.length?<ul className="dk-files">{outputs.slice(0,5).map(file=><li key={file.id}><span className="ws-mark"><Icon name={fileIcon(file.name)}/></span><button type="button" className="ws-name" title={previewable(file)?'Preview in app':'Open in Chat files'} onClick={()=>previewable(file)?run('chatFiles',{chatId,id:file.id,action:'preview'}):setDialog(file.id)}>{file.name}</button><small>{fileSize(file.size)}</small></li>)}
     {outputs.length>5&&<li><button type="button" className="ws-name more" onClick={()=>setDialog('')}>{outputs.length-5} more</button></li>}</ul>:<p>No saved outputs</p>}
   </Card>
   <Card id="background" title="Background" count={commands.length} wide={commands.length>0}>
    {commands.length?<ul className="dk-files">{commands.map(row=><li key={row.id}><span className="ws-mark"><Icon name="terminal"/></span><span className="dk-step mono" title={row.command}>{row.command}</span><small>{row.status==='stopping'?'Stopping…':elapsed(row.created,clock)}</small><button type="button" className="ws-stop" disabled={row.status==='stopping'} aria-label={'Stop '+row.command} title="Stop this command" onClick={()=>run('backgroundStop',{id:row.id})}><Icon name="stop"/></button></li>)}</ul>:<p>Nothing running</p>}
   </Card>
  </div>
  {error&&<p className="error" role="alert">{error}</p>}
  {context&&chat&&<ContextDialog chat={chat} state={state} call={call} close={()=>setContext(false)}/>}
  {dialog!==null&&chatId&&<ChatFilesDialog key={chatId+dialog} chatId={chatId} initialId={dialog||undefined} close={()=>setDialog(null)}/>}
 </div>;
}
