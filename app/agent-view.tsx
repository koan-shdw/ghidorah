// The agent, wherever it is shown (Koan's pick 2026-12-25: version 3 of the sidebar mockup, the Deck): in the
// Workspace panel, where it opens in place, and in its own window. One bar with its name and a menu; one line of
// facts (model, state, time, actions, tokens, checklist); the files it wrote; its brief and its checklist; its steps
// as a time line, each the action list's own row, so it opens to what it returned; its words and its result; and a
// foot that holds the waiting permission, or Stop. The cards and the shared time line of the panel's Agents view and
// the strip of agents that wait for the user are here too: every one reads agent-facts.ts.
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {agentBrief,agentFacts,agentLanes,agentState,askedTool,clock,fileName,plainPermission,stateWords,type AgentFacts,type AgentState} from './agent-facts';
import {agentSteps,approvalWords,elapsed} from './agent-pills';
import {Markdown} from './chat-content';
import {ChatViewContext,cycleChatView,setChatView,useChatView,type ChatViewMode} from './chat-view';
import {useFollowOutput} from './follow-output';
import {Button,Chip,Icon,Menu,Spinner,StatusDot,type MenuItem,type Tone} from './kit';
import {agentModelLabel} from './models';
import {AskedDetail,ToolStep,activityInfo} from './tool-activity';
import type {Approval,Snapshot,ToolCall,Turn} from './types';
import {compact} from './usage-panel';
import './agent-view.css';

type Call=(method:string,args?:any)=>Promise<any>;
type View=Pick<Snapshot,'turns'|'tools'|'approvals'|'background'|'claude'>;
const working=(turn:Pick<Turn,'status'>)=>['running','waiting','stopping'].includes(turn.status);
const problem=(error:unknown)=>String(error).replace(/^(?:Error:\s*)?(?:Error invoking remote method 'app':\s*)?(?:Error:\s*)?/,'');
export const agentName=(turn:Pick<Turn,'automatic'>)=>turn.automatic?.description||turn.automatic?.agentType||'Agent';
const modelOf=(turn:Turn)=>turn.automatic?.resolvedModel||turn.model;
/** The agent's live background row: while there is one, the agent can be stopped. */
export const agentTask=(state:Pick<Snapshot,'background'>,turn:Turn)=>state.background?.find(row=>row.engine==='claude'&&row.chatId===turn.chatId&&row.processId===turn.automatic?.taskId&&row.generation===turn.automatic?.runtimeId&&['running','checking','stopping'].includes(row.status));
const waiting=(state:Pick<Snapshot,'approvals'>,id:string)=>state.approvals.find(row=>row.turnId===id&&row.status==='pending');
/** What a waiting agent wants, in one line. */
export const askWords=(approval:Approval)=>{const words=plainPermission(approval)?approvalWords(approval):'';return words?'Needs your permission: '+words:approval.method.startsWith('clarify')?'Has a question for you':'Needs your answer';};

/** The way back in a bar, in front of its name: the page this one was opened from. */
export function BackCrumb({label,go}:{label:string;go:()=>void}){return <button type="button" className="sb-crumb" aria-label={'Back to '+label} title={'Back to '+label} onClick={go}><Icon name="left"/>{label}</button>;}
export function AgentMark({state}:{state:AgentState}){
 return state==='running'?<span className="ws-mark"><Spinner label="Working"/></span>:state==='ask'?<span className="ws-mark ask" role="img" aria-label="Waiting for you"><i/></span>
  :<span className={'ws-mark '+(state==='done'?'done':'failed')} role="img" aria-label={stateWords[state]}>{state==='done'?'✓':'✕'}</span>;
}
/** How far through its own checklist the agent is. An agent that keeps no checklist shows none. */
export function AgentProgress({facts}:{facts:Pick<AgentFacts,'list'|'done'>}){
 const total=facts.list.length;if(!total)return null;
 return <span className="sv-check" title={facts.done+' of '+total+' steps of its checklist'}><span className="sv-progress" aria-hidden="true"><i style={{width:Math.round(facts.done/total*100)+'%'}}/></span>{facts.done} of {total}</span>;
}
function Answers({approval,run}:{approval:Approval;run:(method:string,args:any)=>void}){
 return <><Button variant="primary" onClick={()=>run('approve',{id:approval.id,choice:'once'})}>Allow once</Button><Button variant="outline" onClick={()=>run('approve',{id:approval.id,choice:'deny'})}>Deny</Button></>;
}

/** The agents that wait for the user, asked for once at the top of the panel whichever of its tools is open, until
 * each is answered. `except`: the agent whose own view is open, which asks in its foot. */
export function AgentNeeds({state,agents,except,open,call}:{state:Pick<Snapshot,'approvals'>;agents:Turn[];except?:string;open:(id:string)=>void;call:Call}){
 const [error,setError]=useState(''),run=(method:string,args:any)=>{setError('');void call(method,args).catch(fault=>setError(problem(fault)));};
 const rows=agents.filter(turn=>working(turn)&&turn.id!==except).flatMap(turn=>{const approval=waiting(state,turn.id);return approval?[{turn,approval}]:[];});
 if(!rows.length&&!error)return null;
 return <>{rows.map(({turn,approval})=><div className="sb-need" role="alert" key={approval.id}><span className="agent-mark ask" aria-hidden="true"/>
  <span className="sb-need-text"><button type="button" title="Open this agent" onClick={()=>open(turn.id)}>{agentName(turn)}</button><small>{askWords(approval)}</small></span>
  {plainPermission(approval)&&approvalWords(approval)?<Answers approval={approval} run={run}/>:<Button variant="outline" onClick={()=>open(turn.id)}>Open</Button>}</div>)}
  {error&&<p className="error" role="alert">{error}</p>}</>;
}

/** An agent as a card: its last steps and what it is on, or its result once it has one; its model, its count of
 * actions and its progress. `own`: its tool calls. */
export function AgentCard({state,turn,own,now,open,call}:{state:View;turn:Turn;own:ToolCall[];now:number;open:(id:string)=>void;call:Call}){
 const facts=useMemo(()=>agentFacts(turn,own),[turn,own]),approval=working(turn)?waiting(state,turn.id):undefined,kind=agentState(turn,!!approval),task=agentTask(state,turn),name=agentName(turn);
 const before=facts.steps.filter(tool=>tool.status!=='running').slice(-2),running=agentSteps([turn],own)[turn.id],[error,setError]=useState('');
 const line=approval?askWords(approval):task?.status==='stopping'?'Stopping…':running||turn.activity||'Working';
 const took=working(turn)?elapsed(turn.created,now):kind==='done'?elapsed(turn.created,turn.finished||turn.created):stateWords[kind];
 return <article className={'dk-agent '+kind} role="group" aria-label={name} data-agent={turn.id}>
  <header><AgentMark state={kind}/><button type="button" className="dk-agent-name" title="Open this agent" onClick={()=>open(turn.id)}>{name}</button><span>{took}</span>
   {task&&<button type="button" className="ws-stop" disabled={task.status==='stopping'} aria-label={'Stop '+name} title="Stop this agent" onClick={()=>{setError('');void call('backgroundStop',{id:task.id}).catch(fault=>setError(problem(fault)));}}><Icon name="stop"/></button>}</header>
  {!working(turn)&&turn.text?<p className="dk-result">{turn.text}</p>:working(turn)?<ol className="dk-ticker">{before.map(tool=><li key={tool.id}>{activityInfo(tool).words}</li>)}<li className="now">{line}</li></ol>:turn.error?<p className="dk-result failed">{turn.error}</p>:null}
  <footer><Chip className="agent-model" title={modelOf(turn)}>{agentModelLabel(modelOf(turn),state.claude?.models)}</Chip><span>{facts.steps.length} {facts.steps.length===1?'action':'actions'}</span><AgentProgress facts={facts}/></footer>
  {error&&<p className="error" role="alert">{error}</p>}
 </article>;
}

/** Every agent of the chat on one time line: a lane each, as long as it has run, a mark where each step started, and
 * the stretch it has waited for the user in the warning colour. */
export function AgentLanes({state,agents,tools,now,open}:{state:Pick<Snapshot,'approvals'>;agents:Turn[];tools:Map<string,ToolCall[]>;now:number;open:(id:string)=>void}){
 const asking=new Set(agents.filter(turn=>working(turn)&&waiting(state,turn.id)).map(turn=>turn.id)),{lanes,span}=agentLanes(agents,tools,asking,now);
 if(!lanes.length)return null;
 const share=(value:number)=>value.toFixed(2)+'%';
 return <section className="dk-card dk-lanes" aria-label="Time line"><h3>Time line <span>{clock(span)}</span></h3>
  {lanes.map(lane=><button type="button" className={'dk-lane '+lane.state} key={lane.id} title={lane.name+' · '+stateWords[lane.state]} onClick={()=>open(lane.id)}><span className="dk-lane-name">{lane.name}</span>
   <span className="dk-lane-track" aria-hidden="true"><i className="run" style={{left:share(lane.from),width:share(lane.width)}}/>{lane.wait&&<i className="wait" style={{left:share(lane.wait.from),width:share(lane.wait.width)}}/>}{lane.marks.map((mark,index)=><b key={index} style={{left:share(mark)}}/>)}</span></button>)}
 </section>;
}

const modes:[ChatViewMode,string][]=[['normal','Normal'],['thinking','Thinking'],['verbose','Verbose']];
const tones:Record<AgentState,Tone>={running:'live',ask:'warning',done:'ok',stopped:'muted',failed:'danger'};
export interface AgentViewProps {state:View;id:string;call:Call;
 /** A way back, in front of the name: the panel's page it was opened from. */back?:{label:string;go:()=>void};
 /** The bar's close button, and its minimize button in the agent's own window. */close?:{label:string;run:()=>void};minimize?:()=>void;
 /** The chat's other agents, one click away, and how one is opened. */others?:Turn[];open?:(id:string)=>void;
 /** Moves the agent to its own window. */popOut?:()=>void;
 /** More rows for the bar's menu, and what makes the bar a handle (pane-controls.tsx). */items?:MenuItem[];handle?:React.HTMLAttributes<HTMLElement>;
 /** A question, a plan to review, project settings or screen control: drawn as the chat draws them, by the window that holds the chat's parts. */requests?:(turn:Turn)=>React.ReactNode;
 /** In its own window: the bar moves the window, and the parent chat is one row away. */alone?:boolean}
export function AgentView({state,id,call,back,close,minimize,others=[],open,popOut,items=[],handle,requests,alone=false}:AgentViewProps){
 const key='agent:'+id,mode=useChatView(key),scroll=useRef<HTMLDivElement>(null),more=useRef<HTMLButtonElement>(null);
 const turn=state.turns.find(row=>row.id===id),own=useMemo(()=>state.tools.filter(tool=>tool.turnId===id),[state.tools,id]);
 const facts=useMemo(()=>agentFacts(turn||{usage:null},own),[turn?.usage,own]),brief=useMemo(()=>turn?agentBrief(turn,state.tools):'',[turn?.automatic,state.tools]);
 const live=!!turn&&working(turn),approval=live?waiting(state,id):undefined;
 const [now,setNow]=useState(Date.now()),[menu,setMenu]=useState<{x:number;y:number}|null>(null),[seen,setSeen]=useState(false),[copied,setCopied]=useState(false),[error,setError]=useState('');
 const follow=useFollowOutput(scroll,[turn?.text,turn?.reasoning,turn?.status,own,approval?.id,mode,id]);
 useEffect(()=>{follow.toBottom();setSeen(false);setCopied(false);setError('');},[id]);
 useEffect(()=>{if(!live)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[live]);
 const run=(method:string,args:any)=>{setError('');return call(method,args).catch(fault=>setError(problem(fault)));};
 if(!turn)return <section className="agent-pane sv-agent" aria-label="Agent"><header className={'sb-bar'+(alone?' is-window':'')} {...handle}>{back&&<BackCrumb label={back.label} go={back.go}/>}<strong>Agent</strong><span className="sb-end">{close&&<Button iconOnly icon="close" className="sb-icon" aria-label={close.label} title={close.label} onClick={close.run}/>}</span></header><p className="workspace-empty">Loading</p></section>;
 const kind=agentState(turn,!!approval),task=agentTask(state,turn),name=agentName(turn),model=modelOf(turn),plain=!!approval&&plainPermission(approval)&&!!approvalWords(approval);
 const step=agentSteps([turn],own)[id]||turn.activity||'Working',ended=turn.finished||turn.lastActivity||turn.created;
 const menuItems:MenuItem[]=[
  ...modes.map(([value,label])=>({label:'View: '+label,icon:'eye',checked:mode===value,title:'Ctrl+O changes the view',action:()=>{setMenu(null);setChatView(key,value);}} as MenuItem)),
  {label:copied?'Copied':'Copy the result',icon:'copy',separator:true,disabled:!turn.text,action:()=>{void navigator.clipboard.writeText(turn.text).then(()=>setCopied(true),()=>{});setMenu(null);}},
  ...(task?[{label:'Stop agent',icon:'stop',disabled:task.status==='stopping',action:()=>{setMenu(null);void run('backgroundStop',{id:task.id});}} as MenuItem]:[]),
  ...(alone?[{label:'Open parent chat',icon:'left',action:()=>{setMenu(null);void run('openParent',{turnId:id});}} as MenuItem]:[]),
  ...(popOut?[{label:'Open in its own window',icon:'popout',action:()=>{setMenu(null);popOut();}} as MenuItem]:[]),
  ...items.map(item=>({...item,action:()=>{setMenu(null);item.action?.();}})),
 ];
 const asked=plain?askedTool(approval!):null,extra=approval&&!plain?requests?.(turn):null;
 return <ChatViewContext.Provider value={mode}><section className={'agent-pane sv-agent'+(alone?' agent-window':'')} data-view-mode={mode} aria-label={'Agent: '+name} onKeyDownCapture={event=>{if(event.ctrlKey&&!event.altKey&&!event.metaKey&&event.code==='KeyO'){event.preventDefault();cycleChatView(key);}}}>
  <header className={'sb-bar'+(alone?' is-window':'')} {...handle}>{back&&<BackCrumb label={back.label} go={back.go}/>}<AgentMark state={kind}/><strong title={name}>{name}</strong>
   <span className="sb-end"><Button ref={more} iconOnly icon="more" className="sb-icon sb-more" aria-label="Agent menu" title="View, copy and more" aria-haspopup="menu" aria-expanded={!!menu} onClick={event=>{const box=event.currentTarget.getBoundingClientRect();setMenu(menu?null:{x:box.left,y:box.bottom+4});}}/>
    {minimize&&<Button iconOnly icon="minus" className="sb-icon" aria-label="Minimize agent window" title="Minimize" onClick={minimize}/>}{close&&<Button iconOnly icon="close" className="sb-icon" aria-label={close.label} title={close.label} onClick={close.run}/>}</span>
   {menu&&<Menu x={menu.x} y={menu.y} label="Agent menu" items={menuItems} close={()=>setMenu(null)}/>}</header>
  {open&&others.length>0&&<nav className="dk-hop" aria-label="Other agents">{others.map(other=>{const state2=agentState(other,working(other)&&!!waiting(state,other.id));
   return <button type="button" key={other.id} title={agentName(other)+' · '+stateWords[state2]} onClick={()=>open(other.id)}>{state2==='running'?<Spinner label="Working"/>:<StatusDot tone={tones[state2]}/>}<span>{agentName(other)}</span></button>;})}</nav>}
  <div className="sv-meta"><Chip className="agent-model" title={model}>{agentModelLabel(model,state.claude?.models)}</Chip><span className={kind==='ask'?'ask':kind==='running'?'live':kind==='failed'?'failed':undefined} role="status">{kind==='ask'?'Waiting for you':task?.status==='stopping'?'Stopping…':stateWords[kind]}</span>
   <span title="Time at work">{clock((live?Math.max(now,Date.now()):ended)-turn.created)}</span><span>{facts.steps.length} {facts.steps.length===1?'action':'actions'}</span>{facts.tokens!=null&&<span>{compact(facts.tokens)} tokens</span>}{turn.effort&&<span title="Reported thinking effort">{turn.effort}</span>}
   <AgentProgress facts={facts}/>{mode!=='normal'&&<Chip>{modes.find(item=>item[0]===mode)![1]} view</Chip>}</div>
  {facts.files.length>0&&<div className="sv-files"><span>Wrote</span>{facts.files.map(file=><button type="button" className="kit-chip" key={file} title={'Open '+file} onClick={()=>void run('chatLink',{turnId:id,href:file})}><Icon name="doc"/>{fileName(file)}</button>)}</div>}
  {brief&&<details className="sv-brief"><summary><span>Brief</span><span className="sv-one">{brief}</span></summary><div className="sv-brief-body"><Markdown text={brief} turnId={id}/></div></details>}
  {facts.list.length>0&&<details className="sv-brief sv-list"><summary><span>Checklist</span><span className="sv-one">{facts.list.find(item=>item.status==='in_progress')?.content||(facts.done===facts.list.length?'All done':facts.list.find(item=>item.status!=='completed')?.content)}</span></summary>
   <ol>{facts.list.map((item,index)=><li key={item.id+':'+index} className={item.status==='completed'?'done':item.status==='in_progress'?'doing':undefined}>{item.content}</li>)}</ol></details>}
  {error&&<p role="alert" className="error">{error}</p>}
  <div className="sv-scroll" ref={scroll} onScroll={follow.onScroll}>
   <ol className="sv-steps rail" aria-label="Steps">
    {facts.steps.map((tool,index)=><li key={tool.id} className={index===facts.steps.length-1&&live?(approval?'asked':tool.status==='running'?'now':undefined):undefined}><ToolStep tool={tool} at={tool.started!=null?clock(tool.started-turn.created):undefined}/></li>)}
    {turn.reasoning&&mode!=='normal'&&<li className="think"><details className="thinking" open={mode==='verbose'}><summary>Thinking</summary><Markdown text={turn.reasoning} turnId={id}/></details></li>}
    {live&&turn.text&&<li className="say"><Markdown text={turn.text} turnId={id}/></li>}
    {live&&!approval&&!own.some(tool=>tool.status==='running')&&<li className="now"><span className="sv-wait">{task?.status==='stopping'?'Stopping…':step}</span></li>}
    {extra&&<li className="asked">{extra}</li>}
   </ol>
   {!live&&turn.text&&<div className="sv-result"><h4>Result</h4><Markdown text={turn.text} turnId={id}/><small>{elapsed(turn.created,ended)} · {facts.steps.length} {facts.steps.length===1?'action':'actions'}{facts.tokens!=null?' · '+compact(facts.tokens)+' tokens':''}</small></div>}
   {turn.error&&<div className="turn-error">{turn.error}</div>}
  </div>
  {approval&&plain?<footer className="sv-foot ask">{seen&&asked&&<div className="sv-asked"><AskedDetail tool={asked}/></div>}<span className="sv-say"><span className="agent-mark ask" aria-hidden="true"/><span>Needs your permission: <code>{approvalWords(approval)}</code></span></span>
    <Button variant="outline" aria-expanded={seen} onClick={()=>setSeen(!seen)}>{seen?'Hide it':'See it'}</Button><Answers approval={approval} run={(method,args)=>void run(method,args)}/></footer>
   :approval?<footer className="sv-foot ask"><span className="sv-say"><span className="agent-mark ask" aria-hidden="true"/><span>{askWords(approval)}</span></span><Button variant="outline" onClick={()=>scroll.current?.scrollTo({top:scroll.current.scrollHeight})}>Go to it</Button></footer>
   :live?<footer className="sv-foot"><span className="sv-say"><Spinner label="Working"/><span>{task?.status==='stopping'?'Stopping…':step}</span></span>{task&&<Button variant="outline" disabled={task.status==='stopping'} onClick={()=>void run('backgroundStop',{id:task.id})}>Stop agent</Button>}</footer>
   :<footer className="sv-foot"><span className="sv-say"><span>{kind==='done'?'The result went back to the chat.':kind==='stopped'?'Stopped after '+facts.steps.length+(facts.steps.length===1?' action.':' actions.'):'Ended with a fault after '+facts.steps.length+(facts.steps.length===1?' action.':' actions.')}</span></span>{alone&&<Button variant="outline" onClick={()=>void run('openParent',{turnId:id})}>Open parent chat</Button>}</footer>}
 </section></ChatViewContext.Provider>;
}
