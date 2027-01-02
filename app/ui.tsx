// Tokens and themes load before every other stylesheet; every style in the app is written in their terms.
import './tokens.css';
import './themes.css';
import './kit.css';
import './share-ui.css';
import {ShareSettings,ShareCard} from './share-ui';
import {RelevantRow} from './relevant-row';
import {SideAnswerCard,SideAnswerRows} from './side-answer-card';
import {HandoverNotice,HandoverReply,startHandoff} from './handover-ui';
import {SideChatNotice} from './chat-notice';
import {PlanChecklist} from './plan-checklist';
import {isJoinedTurn,replyParts} from './turn-joins';
import appIcon from '../assets/icon.png';
import {applyTurnStream} from './turn-stream';
import {TurnStatus,turnModelLabel} from './turn-status';
import {ContextControls} from './context-dialog';
import {backendSendError} from './backend-state';
import {WakeWindow} from './wake-window';
import {VoiceWindow} from './voice-window';
import {VoicesWindow} from './voices-window';
import {chatActivity} from './activity';
import {readTree,reconcileTree,paneKind,readPaneWorkspace,workspaceTitle} from './pane-layout';
import {allPaneIds,findGroupOfPane,setActivePane,insertAtGroup,type LayoutNode} from './pane-tree';
import {WorkspaceWindow} from './workspace-window';
import {PaneShell,windowTree} from './pane-shell';
import {PaneHeader,PaneMore} from './pane-controls';
import {readChatLayout} from './chat-layout';
import {ChoiceMenu,Switch} from './kit';
import {applyLook,watchLook} from './look';
import {SettingsDialog,SettingsCard} from './settings-dialog';
import {useShare} from './share-dialog';
import {useWorktree} from './worktree-dialog';
import {UpdateWindow,UpdateChip,UpdatesSettings,hermesWaiting,hermesWaitingNote} from './update-window';
import {DecisionSettings,SideAnswerSettings} from './picker-settings';
import {isPicker,picker} from './pickers';
import {AlwaysOnSettings,RemoteSettings,RoutinesSettings,VoiceSettings,ClaudeConnection,SecuritySettings,SupplierDot,PublishingSettings,BrowserSettings} from './settings-pages';
import {MemorySettings} from './memory-settings';
import {ChatViewContext,ChatViewSelect,cycleChatView,setChatView,useChatView} from './chat-view';
import {ChatActions,BackendStatus,WorkspaceSwitch,chatDock,permissionModes} from './chat-chrome';
import {VoiceLineMark} from './voice-line-ui';
import {RoomWindow} from './room-window';
import {markWorkspaceSeen,newsText,workspaceNews,workspaceSeen} from './workspace-news';
import {ModelUsageTooltip} from './model-usage-tooltip';
import {SidebarIcon} from './kit';
import {AppOverview} from './app-overview';
import {AppWindow} from './app-window';
import {ChatTitleMark} from './chat-app-mark';
import {latestChat} from './sidebar';
import {apiSuppliers} from './api-catalog';
import {ApiConnectionSettings} from './api-settings';
import {ImageSettings} from './image-settings';
import React,{useCallback,useContext,useEffect,useId,useMemo,useRef,useState} from 'react';
import {rowIndex,sameRow,stabilize,type RowIndex} from './row-memo';
import {heldRevision,heldState,subscribeState,takeState} from './state-feed';
import {useWindowTitle} from './window-title';
import {errorText} from './error-text';
import {createRoot} from 'react-dom/client';
import {Markdown,ToolActivity,SavedMessageDialog,type SavedMessage} from './chat-content';
import {ChatFilesButton} from './chat-files-panel';
import './chat-files.css';
import {useFollowOutput} from './follow-output';
import {Wizard} from './wizard';
import {VendorIcon} from './vendor-icons';
import {SubscriptionsSettings} from './subscriptions-settings';
import {AgentPills} from './agent-pills';
import {AgentView} from './agent-view';
import {runningReply,sendNowCheck,sendsNow,waitsItsTurn} from './send-now';
import type {FileRequest} from './chat-links';
import type {Snapshot,Turn,Mode,Chat} from './types';
import {modelLabel,modelEfforts,providerFor} from './models';
import {modelStatus} from './availability';
// Main-process errors arrive wrapped by Electron; show the app's own message.
import {UsagePanel} from './usage-panel';
import {contextTooltip,creditsLink} from './usage';
import {ModelPool} from './model-pool';
import {McpSettings} from './mcp-settings';
import {PluginsSettings} from './plugins-settings';
import {Composer,AttachmentImage} from './composer';
import {GoalPanel} from './goal-panel';
import {SidebarPanel} from './sidebar-panel';
import {WorkspacePanel,type WorkspaceView} from './workspace-panel';
import {WelcomeArt,artFontNames,defaultArtFont,loadArt} from './welcome-art';
// Chromium's own zoom steps. Every window applies the saved size and font when it opens and when another window changes them.
const textSizes=[0.8,0.9,1,1.1,1.25,1.5,1.75,2];
const savedTextSize=()=>{const value=Number(localStorage.getItem('text-size'));return textSizes.includes(value)?value:1;};
// Settings, Appearance, Font: the main fonts, listed when Windows has them; Helvetica first (Koan 2026-10-16). Code stays Consolas.
const uiFonts=['Helvetica','Helvetica Neue','Helvetica Now Text','Helvetica Now Display','Arial','Segoe UI','Neue Haas Grotesk Text Pro','Univers','Futura','Avenir','Avenir Next','Gill Sans','Inter','Roboto','SF Pro Text','IBM Plex Sans','Open Sans','Calibri','Aptos','Verdana','Georgia','Times New Roman'];
const savedFont=()=>{const value=localStorage.getItem('ui-font');return value&&uiFonts.includes(value)?value:'Helvetica';};
// While Windows's list loads only the current font shows; if it cannot be read, every main font shows.
const fontChoices=(installed:string[]|undefined,current:string)=>{if(!installed)return [current];const have=new Set(installed.map(name=>name.toLowerCase()));return installed.length?uiFonts.filter(font=>have.has(font.toLowerCase())||font===current):uiFonts;};
const appearance=()=>{window.desktop.textSize(savedTextSize());document.documentElement.style.setProperty('--ui-font',JSON.stringify(savedFont()));};
import './ui.css';
import './chat-content.css';
import './sidebar.css';
import './settings-dialog.css';
import {Question} from './question';
import './question.css';
const api=window.desktop;
const modes=permissionModes;
const empty:Snapshot={projects:[],chats:[],turns:[],tools:[],approvals:[],connected:false,backend:'starting',providerStatus:'Not connected'};
function QuestionReview({state,item,call}:{state:Snapshot;item:any;call:(method:string,args:any)=>Promise<any>}){
 const text=JSON.stringify(item.params),actions=(state.workReview||[]).filter(action=>text.includes(action.id));
 return actions.length?<WorkReview state={{...state,workReview:actions}} call={call} heading="Review action"/>:null;
}
const activeStates=new Set(['queued','dispatching','running','waiting','stopping','needs-model']);
const statusText=(status:string)=>({queued:'Queued',dispatching:'Starting',running:'Working',waiting:'Waiting for approval',stopping:'Stopping…',completed:'Completed','needs-model':'Choose a model',partial:'Partly completed',failed:'Failed',interrupted:'Interrupted',stopped:'Stopped'}[status]||status);
function WorkReview({state,call,heading='Work review'}:{state:Snapshot;call:(method:string,args?:any)=>Promise<any>;heading?:string}){
 const [notes,setNotes]=useState<Record<string,string>>({}),[dismissed,setDismissed]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState('');
 const reviewKey=(state.workReview||[]).map(row=>row.id).sort().join('|');
 if(!state.workReview?.length||dismissed===reviewKey)return null;
 return <details className="work-review"><summary>{heading} · {state.workReview.length} uncertain {state.workReview.length===1?'action':'actions'}<button type="button" className="work-review-close" aria-label="Close work review" title="Close work review" onClick={event=>{event.preventDefault();event.stopPropagation();setDismissed(reviewKey);}}>×</button></summary><p>Check the affected file or service and record what happened. Recording the outcome releases the hold. Then answer the question or send a message to continue.</p>{error&&<p className="error" role="alert">{error}</p>}{state.workReview.map(action=>{
  const turn=state.turns.find(t=>t.id===action.job),chat=state.chats.find(c=>c.id===turn?.chatId)||state.chats.find(c=>state.turns.find(t=>t.id===turn?.parentTurnId)?.chatId===c.id);
  return <details className="tool" key={action.id} open={heading==='Review action'||undefined}><summary>{action.name} · {chat?.title||'Saved work'}</summary><pre>{JSON.stringify(action.args,null,2)}</pre><pre>{typeof action.result==='string'?action.result:JSON.stringify(action.result,null,2)}</pre><label>Checked outcome<textarea aria-label={'Checked outcome for '+action.id} value={notes[action.id]||''} onChange={event=>setNotes({...notes,[action.id]:event.target.value})}/></label><button type="button" disabled={!!busy||(notes[action.id]||'').trim().length<5} onClick={()=>{setBusy(action.id);setError('');void call('inspectWork',{id:action.id,note:notes[action.id]}).catch(error=>setError(errorText(error))).finally(()=>setBusy(''));}}>{busy===action.id?'Recording…':'Record checked outcome'}</button></details>;
 })}</details>;
}
function BackgroundProcesses({state,turnId,call}:{state:Snapshot;turnId:string;call:(method:string,args?:any)=>Promise<any>}){
 const viewMode=useContext(ChatViewContext),rows=(state.background||[]).filter(row=>row.turnId===turnId);
 return <>{rows.map(row=><details className="background-process" key={row.id+viewMode} open={viewMode==='verbose'} data-process-id={row.id} data-status={row.status}>
  <summary><span className={'dot '+(row.status==='running'?'running':row.status==='lost'?'uncertain':'completed')}/><span>{row.command}</span><strong>{({checking:'Checking',running:'Running',stopping:'Stopping…',exited:'Exited',stopped:'Stopped',lost:'Needs inspection'})[row.status]}{row.exitCode!==undefined?' · '+row.exitCode:''}</strong></summary>
  {row.output&&<pre>{row.output}</pre>}{row.error&&<p className="hint">{row.error}</p>}
  {['running','checking','stopping'].includes(row.status)&&<div><button disabled={row.status==='stopping'} aria-label={'Stop process '+row.processId} onClick={()=>void call('backgroundStop',{id:row.id}).catch(()=>{})}>Stop process</button>{row.engine!=='claude'&&<button onClick={()=>void call('backgroundRefresh').catch(()=>{})}>Refresh status</button>}</div>}
 </details>)}</>;
}
function JoinedMessage({state,turn,call}:{state:Snapshot;turn:Turn;call:(method:string,args?:any)=>Promise<any>}){
 const share=useShare(state,call,turn.chatId);
 return <>{share.element}<div className="user-message" data-turn-id={turn.id} tabIndex={-1} onContextMenu={event=>{event.stopPropagation();share.open(turn)(event);}}>
  <HandoffOrigin turn={turn}/><Markdown message text={turn.prompt} turnId={turn.id}/>
  {!!turn.attachments?.length&&<div className="attachments sent-attachments">{turn.attachments.map(item=>item.kind==='image'?<AttachmentImage key={item.id} item={item} chatId={turn.chatId}/>:<ChatFilesButton className="attachment" key={item.id} chatId={turn.chatId} id={'upload:'+item.id}>{item.name}</ChatFilesButton>)}</div>}
  {share.actions(turn)}
 </div></>;
}
function Response({state,t,call,pool,addModel}:{state:Snapshot;t:Turn;call:(method:string,args?:any)=>Promise<any>;pool:string[];addModel?:()=>void}){
 const viewMode=useContext(ChatViewContext);
 return <>
  {t.automatic?.kind==='agent'&&<button className="agent-open" onClick={()=>void call('openJob',{id:t.id})}>Open agent</button>}
  <div className="model-label" title={t.automatic?.resolvedModel}>{turnModelLabel(t,model=>modelLabel(model,state.claude?.models))}{t.automatic?.kind==='agent'&&t.effort&&<span title="Reported thinking effort">{t.effort}</span>}<TurnStatus turn={t} tools={state.tools} approvals={state.approvals}/></div>
  <PlanChecklist tools={state.tools.filter(tool=>tool.turnId===t.id)} before={()=>{const earlier=new Set(state.turns.filter(turn=>turn.chatId===t.chatId&&turn.created<t.created).map(turn=>turn.id));return state.tools.filter(tool=>earlier.has(tool.turnId));}} working={activeStates.has(t.status)}/>
  {t.reasoning&&<details className="thinking" key={viewMode} open={viewMode!=='normal'}><summary>Thinking</summary><Markdown text={t.reasoning} turnId={t.id}/></details>}
  {replyParts(t,state.tools,state.turns).map(part=><React.Fragment key={part.message?.id||'tail'}><ToolActivity tools={part.tools}/>{part.text&&<Markdown text={part.text} turnId={t.id}/>}
   {part.message&&<JoinedMessage state={state} turn={part.message} call={call}/>}
  </React.Fragment>)}
  <HandoverReply state={state} t={t} call={call}/><BackgroundProcesses state={state} turnId={t.id} call={call}/>
  <TurnRequests state={state} t={t} call={call}/>
  {t.routeNotice&&<div className="hint">{t.routeNotice}</div>}{t.error&&<div className="turn-error">{t.error}</div>}
  {t.status==='needs-model'&&<div className="model-prompt" aria-label="Choose a replacement model">{(t.models||[t.model]).map(replace=><label key={replace}>Replace {modelLabel(replace,state.claude?.models)}<select aria-label={'Replace '+modelLabel(replace,state.claude?.models)} value="" onChange={event=>{if(event.target.value)void call('chooseTurnModel',{id:t.id,replace,model:event.target.value});}}><option value="">Choose a model…</option>{pool.filter(model=>state.availableModels?.includes(model)&&!(t.models||[]).some(item=>item!==replace&&item===model)).map(model=><option key={model} value={model}>{modelLabel(model,state.claude?.models)}</option>)}</select></label>)}{addModel&&<button onClick={addModel}>Add model</button>}<button onClick={()=>void call('chooseTurnModel',{id:t.id,model:null})}>Skip message</button></div>}
  {['running','dispatching'].includes(t.status)&&!t.text&&<div className="working-mark" aria-label="Working">✳</div>}
 </>;
}
// What a reply waits on the user for: a question, a plan to review, project settings, screen control or a permission.
// The agent's own view (agent-view.tsx) draws the same for the ones that need more than Allow or Deny.
function TurnRequests({state,t,call}:{state:Pick<Snapshot,'approvals'|'chats'|'claude'>&Partial<Snapshot>;t:Turn;call:(method:string,args?:any)=>Promise<any>}){
 return <>
  {state.approvals.filter(a=>a.turnId===t.id&&a.status==='pending').map(a=>a.method.startsWith('clarify')?<Question key={a.id} item={a} call={call} review={<QuestionReview state={state as Snapshot} item={a} call={call}/>}/>:<div className="approval" key={a.id} role="alert"><strong>{a.method==='project-trust'?'Project settings review':a.params.plan?'Review plan':a.params.screenApp?'Screen control':'Permission requested'}</strong><p>{state.chats.find(c=>c.id===t.chatId)?.title} · {modelLabel(t.model,state.claude?.models)}</p>{a.params.directory&&<p>{a.params.directory}</p>}{a.params.plan?<Markdown text={a.params.plan} turnId={t.id}/>:<pre>{a.params.description||a.params.command||JSON.stringify(a.params,null,2)}</pre>}{a.waiting?<p>{a.waiting}</p>:<div>{a.params.screenApp?<><button className="primary" onClick={()=>void call('approve',{id:a.id,choice:'once'})}>Allow for this chat</button><button onClick={()=>void call('approve',{id:a.id,choice:'always'})}>Always</button><button onClick={()=>void call('approve',{id:a.id,choice:'deny'})}>No</button></>:<><button className="primary" onClick={()=>void call('approve',{id:a.id,choice:'once'})}>{a.method==='project-trust'?'Trust and continue':a.params.plan?'Approve plan':'Allow once'}</button><button onClick={()=>void call('approve',{id:a.id,choice:'deny'})}>{a.method==='project-trust'?(a.params.sourceDiscovery?'Skip this operation':'Continue without project settings'):a.params.plan?'Keep planning':'Deny'}</button></>}</div>}</div>)}
 </>;
}
function TurnResponse({state,t,call,pool,chatId,addModel}:{state:Snapshot;t:Turn;call:(method:string,args?:any)=>Promise<any>;pool:string[];chatId:string;addModel?:()=>void}){
 return t.jobs?.length?<section className="parallel-results" aria-label="Parallel results"><header><strong>{new Set(t.jobs.map(id=>state.turns.find(job=>job.id===id)?.chatId)).size} models · {statusText(t.status)}</strong>{activeStates.has(t.status)&&<button onClick={()=>void call('stop',{chatId,turnId:t.id})}>Stop group</button>}</header>{t.routeNotice&&<p className="hint">{t.routeNotice}</p>}{t.jobs.map(id=>{const job=state.turns.find(job=>job.id===id);return job?<section key={id} className="parallel-result" data-job-id={id} data-status={job.status}><div className="job-actions"><button onClick={()=>void call('openJob',{id})}>Open {modelLabel(job.model,state.claude?.models)} ↗</button>{activeStates.has(job.status)&&<button onClick={()=>void call('stop',{chatId:job.chatId})}>Stop job</button>}</div>{job.automatic?<div className="hint">{job.automatic.kind==='agent'?'Agent · '+job.automatic.description:'Background update'}</div>:job.prompt!==t.prompt&&<div className="user-message"><Markdown message text={job.prompt} turnId={job.id}/></div>}<Response state={state} t={job} call={call} pool={pool} addModel={addModel}/></section>:null;})}</section>:<Response state={state} t={t} call={call} pool={pool} addModel={addModel}/>;
}
// SPEED-PLAN 6: a message re-renders only when its own records change (row-memo.ts). Pass stable functions.
const TurnRow=React.memo(function TurnRow(props:{state:Snapshot;t:Turn;call:(method:string,args?:any)=>Promise<any>;pool:string[];chatId:string;addModel?:()=>void;index:RowIndex}){
 return <TurnResponse state={props.state} t={props.t} call={props.call} pool={props.pool} chatId={props.chatId} addModel={props.addModel}/>;
},sameRow as any);
function useStable<A extends unknown[],R>(fn:(...args:A)=>R){const ref=useRef(fn);ref.current=fn;return useCallback((...args:A)=>ref.current(...args),[]);}
// SPEED-PLAN 6: each keystroke still saves the draft at once (a pop-out window or an offline send reads it), but the
// window's own chat list, which re-renders every message, takes it 300 ms after typing stops, or at once on send,
// chat switch, leaving the box and close.
function useDraftSaver(save:(chatId:string,text:string)=>void,show:(chatId:string,text:string)=>void=()=>{}){
 const pending=useRef<{chatId:string;text:string}|null>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),persist=useStable(save),local=useStable(show);
 const flush=useCallback(()=>{clearTimeout(timer.current);const row=pending.current;pending.current=null;if(row)local(row.chatId,row.text);},[local]);
 const queue=useCallback((chatId:string,text:string)=>{persist(chatId,text);if(pending.current&&pending.current.chatId!==chatId)flush();pending.current={chatId,text};clearTimeout(timer.current);timer.current=setTimeout(flush,300);},[flush,persist]);
 useEffect(()=>{
  const out=(event:FocusEvent)=>{if((event.target as HTMLElement|null)?.getAttribute?.('aria-label')==='Message')flush();};
  window.addEventListener('blur',flush);window.addEventListener('beforeunload',flush);document.addEventListener('focusout',out);
  return()=>{window.removeEventListener('blur',flush);window.removeEventListener('beforeunload',flush);document.removeEventListener('focusout',out);flush();};
 },[flush]);
 return {queue,flush};
}
function useMessageReference(chatId:string,turns:Turn[],scroller:React.RefObject<HTMLDivElement|null>,moved:()=>void){
 const [reference,setReference]=useState<{chatId:string;turnId:string}|null>(null);
 useEffect(()=>api.onSelectChat((id,turnId)=>{if(turnId)setReference({chatId:id,turnId});}),[]);
 useEffect(()=>{if(!reference||reference.chatId!==chatId)return;const frame=requestAnimationFrame(()=>{const message=scroller.current?.querySelector<HTMLElement>('[data-turn-id="'+reference.turnId+'"]');if(message){message.scrollIntoView({block:'start'});moved();message.focus({preventScroll:true});setReference(null);}});return()=>cancelAnimationFrame(frame);},[chatId,turns,reference]);
}
function HandoffOrigin({turn}:{turn:Turn}){
 const [error,setError]=useState(''),[saved,setSaved]=useState<SavedMessage|null>(null);
 async function open(){setError('');try{const result=await api.invoke('chatLink',{turnId:turn.id,href:'tris-chat:'+turn.handoff!.sourceChatId+'#'+turn.handoff!.sourceTurnId});if(result?.savedMessage)setSaved(result.savedMessage);}catch(e){setError(errorText(e));}}
 return turn.handoff?<>{saved&&<SavedMessageDialog record={saved} close={()=>setSaved(null)}/>}<div className="handoff-origin"><button onClick={()=>void open()}>From {turn.handoff.title}</button>{error&&<span role="alert">{error}</span>}</div></>:null;
}
// A message that waits behind the running reply (Koan's pick 2026-11-18, version 3 of the Send now mockup): what it
// waits for, Send now where Stop would free it (sendNowCheck), and its remove button, all inside its bubble.
function WaitingRow({t,turns,call}:{t:Turn;turns:Turn[];call:(method:string,args?:any)=>Promise<any>}){
 const own=turns.filter(row=>row.chatId===t.chatId),reply=runningReply(own),check=sendNowCheck(t,own,reply);
 return <div className="waiting-row"><span title={check.ok?undefined:check.why}>{t.paused?'Paused':t.status==='queued'&&t.hold?t.hold:reply?'Waits its turn':'Sending'}</span>
  {check.ok&&<button className="send-now" title="Stops the running reply and sends this now" onClick={()=>void call('sendNow',{chatId:t.chatId,id:t.id}).catch(()=>{})}>Send now</button>}
  <button className="waiting-remove" aria-label="Cancel queued message" title="Cancel queued message" onClick={()=>void call('cancelQueued',{id:t.id}).catch(()=>{})}>×</button></div>;
}
// A message as its chat shows it, in the main window and in the chat's own window: where it came from, what it says
// (or what kind of automatic message it is), its files, and while it waits, why and the way to send it.
function PromptRow({t,turns,call}:{t:Turn;turns:Turn[];call:(method:string,args?:any)=>Promise<any>}){
 return <><HandoffOrigin turn={t}/><div className={t.automatic||t.goal?.automatic?"hint":waitsItsTurn(t)?"user-message waiting":"user-message"}>{t.automatic?(t.automatic.kind==='agent'?'Agent · '+t.automatic.description:t.automatic.source==='self'?'Claude woke itself up':t.automatic.source==='other-session'?'Message from another Claude session':'Background update'):t.goal?.automatic?(t.prompt.startsWith('[Starting')?'Goal started':'Continuing goal'):<Markdown message text={t.prompt} turnId={t.id}/>}{t.attachments?.length?<div className="attachments sent-attachments">{t.attachments.map(item=>item.kind==='image'?<AttachmentImage key={item.id} item={item} chatId={t.chatId}/>:<ChatFilesButton className="attachment" key={item.id} chatId={t.chatId} id={'upload:'+item.id}><span>{item.kind==='pdf'?'PDF':'▤'}</span><span>{item.name}</span>{item.pages&&<small>{item.pages} pages</small>}</ChatFilesButton>)}</div>:null}{t.paused&&t.status==='queued'&&<span className="queued-paused">Paused after restart <button onClick={()=>void call('sendPaused',{id:t.id}).catch(()=>{})}>Send</button></span>}{/* Waiting on a usage limit (Koan 2026-11-14): the supplier's own usage page is one click away; after a reset used there, or with credits on, the message goes by itself. */}{!t.paused&&t.status==='queued'&&t.resume?.reason==='limit'&&creditsLink(providerFor(t.model))&&<span className="queued-paused">Waiting on the usage limit <button onClick={()=>void call('link',{kind:creditsLink(providerFor(t.model))}).catch(()=>{})}>Resets and credits ↗</button></span>}{waitsItsTurn(t)&&<WaitingRow t={t} turns={turns} call={call}/>}</div></>;
}
// An agent in its own window: the same view the Workspace panel opens in place (agent-view.tsx), with the window's
// buttons in its bar. It takes the look like every other window.
function AgentWindow({id}:{id:string}){
 const [state,setState]=useState(empty);
 useEffect(()=>watchLook(),[]);
 useEffect(()=>{const stop=subscribeState(setState,updates=>setState(state=>applyTurnStream(state,updates)));if(!heldState())void api.invoke('state').then(takeState).catch(()=>{});return stop;},[]);
 const call=(method:string,args?:any)=>api.invoke(method,args),own=state.turns.find(turn=>turn.id===id);
 useWindowTitle(own?.automatic?.kind==='agent'&&'Agent · '+own.automatic.description);
 return <AgentView alone state={state} id={id} call={call} minimize={()=>void call('window',{action:'minimize'}).catch(()=>{})} close={{label:'Close agent window',run:()=>void call('window',{action:'close'}).catch(()=>{})}} requests={turn=><TurnRequests state={state} t={turn} call={call}/>}/>;
}
function chatEngineError(state:Snapshot,chat?:Chat){return backendSendError(state.backend,[...(chat?.lockedModel?[chat.lockedModel]:[]),...(chat?.selectedModels||(chat?.selected?['deepseek-flash']:[]))]);}
function BackendNotice({state,call}:{state:Snapshot;call:(method:string,args?:any)=>Promise<any>}){
 const [retrying,setRetrying]=useState(false);
 if(state.backend==='ready')return null;
 const starting=retrying||state.backend==='starting';
 const words=starting?'Starting chat engine… You can keep writing.':'Chat engine offline. Your draft is saved.';
 return <div className="backend-notice" role="status" title={words}><span>{words}</span>{!starting&&<button onClick={()=>{setRetrying(true);void call('restart').catch(()=>{}).finally(()=>setRetrying(false));}}>Restore connection</button>}</div>;
}
// The parts of a chat that the main window, a pane of it and the chat's own window all show are written once, below
// (2026-12-28). Each used to be written in the main chat and again in SideJob, and the second copy fell behind.
const suppliersConnected=(state:Snapshot)=>state.connected||Boolean(state.codex?.connected)||Boolean(state.claude?.connected)||Boolean(state.apiProviders?.some(row=>row.connected));
// A plugin command runs in the plugin, so it needs no model: it sends with no model connected.
const isPluginCommand=(state:Snapshot,draft:string)=>!!state.commands?.some(command=>command.kind==='Plugin command'&&command.name===draft.trimStart().split(/\s/,1)[0]);
// No model in this chat can answer: none picked or always used, no picker or model on select duty, and no model the
// chat stands on (Chat.standing). A chat that has one never asks: its lit chip answers (Koan 2026-12-24).
function needsModel(state:Snapshot,chat:Chat|undefined,draft:string){
 const picks=chat?.selectedModels||(chat?.selected?['deepseek-flash']:[]);
 return suppliersConnected(state)&&!!chat&&!state.decisionEngine?.connected&&!chat.selector&&!picks.length&&!chat.lockedModel&&!chat.standing&&!isPluginCommand(state,draft);
}
// A message sent before any model has loaded: with a supplier connected it waits and sends itself when they arrive;
// with none, the way to connect one opens. The function it gives says whether the message was held.
function useModelsWait(state:Snapshot,setError:(text:string)=>void,send:()=>void,connect:()=>void){
 const [pending,setPending]=useState(false),latest=useRef(send);latest.current=send;
 useEffect(()=>{if(pending&&state.availableModels?.length){setPending(false);setError('');latest.current();}},[pending,state.availableModels?.length]);
 return (draft:string)=>{if((state.availableModels||[]).length||isPluginCommand(state,draft))return false;if(suppliersConnected(state)){setPending(true);setError('Models are still loading. Your message sends when they are ready.');}else connect();return true;};
}
// The Hairline pick, once installed, turns the chat title into a /hairline-create draft (the chat menu's Make artwork).
function artworkAction(state:Snapshot,chat:Chat|undefined,draft:string,disabled:boolean,write:(text:string)=>void){
 const command=state.commands?.find(command=>command.name.endsWith(':hairline-create'));
 return command&&chat?{label:"Make artwork for this chat's topic",title:'Draw a Hairline figure for “'+chat.title+'”',disabled,run:()=>write(command.name+' '+chat.title+(draft.trim()?'\n\n'+draft:''))}:undefined;
}
function ArchivedNotice({chat,call}:{chat?:Chat;call:(method:string,args?:any)=>Promise<any>}){
 return chat?.archived?<div className="workspace-notice">Archived chat <button onClick={()=>void call('sidebarChat',{action:'archive',chatId:chat.id,archived:false}).catch(()=>{})}>Restore</button></div>:null;
}
// Under a chat's messages: the message box, with everything the chat has to say placed where it cannot move the chat
// (Koan 2026-12-30). What is tall (an error, a side answer, a share
// card) lies over the end of the chat, above the box. What is one line (the engine's state, no model to answer, a note
// from the caller, what Enter does while a reply runs) shows small and dull in the box's top right corner; the first
// one that applies shows. before: what only the main window adds above the box. notes: the caller's one-line notes.
// Topmost above the box: the row of the chat's one relevant link and picture (relevant-row.tsx), so its coming and
// going moves nothing else there.
function ChatBottom({className,state,chat,chatId,turns,scroller,call,error,dismiss,draft,connections,before,notes,box,boxKey,correction,sendNowOn,under}:{className:string;state:Snapshot;chat?:Chat;chatId:string;/** The chat's messages and the part of the window they scroll in: what the row of the relevant link and picture reads. */turns:Turn[];scroller:React.RefObject<HTMLElement|null>;call:(method:string,args?:any)=>Promise<any>;error:string;dismiss:()=>void;draft:string;connections:()=>void;before?:React.ReactNode;notes?:React.ReactNode;box:Omit<React.ComponentProps<typeof Composer>,'sendError'|'waves'|'commands'|'attachments'|'draft'|'hint'|'notes'|'above'>;boxKey?:string;correction:boolean;sendNowOn:boolean;under?:React.ReactNode}){
 return <div className={className}>
  {before}
  <Composer key={boxKey} sendError={chatEngineError(state,chat)} waves={state.voice?.listening?.waves} commands={state.commands} attachments={chat?.attachments} draft={draft} {...box}
   hint={correction?sendNowOn?'Enter stops the reply and sends now':'Enter waits its turn':undefined}
   above={<>{chatId&&<RelevantRow key={chatId} chatId={chatId} replies={turns.map(turn=>({id:turn.id,text:turn.text||'',busy:activeStates.has(turn.status)}))} own={(state.share?.pages||[]).filter(page=>page.chatId===chatId).map(page=>page.link)} scroller={scroller} call={call}/>}{error&&<div className="error" role="alert">{error}<button aria-label="Dismiss error" onClick={dismiss}>×</button></div>}{chatId&&<SideAnswerCard state={state} call={call} chatId={chatId}/>}{chatId&&<ShareCard state={state} call={call} chatId={chatId}/>}</>}
   notes={<><BackendNotice state={state} call={call}/>
    {chat?.engineNotice&&<div className="backend-notice" role="status" title={chat.engineNotice}><span>{chat.engineNotice}</span></div>}
    {needsModel(state,chat,draft)&&draft.trim()&&<div className="model-prompt" title="No model in this chat can answer now. Add one to the chat, or check Connections."><span>No model in this chat can answer now.</span><button onClick={connections}>Open Connections</button></div>}
    {notes}</>}/>
  {under}
 </div>;
}
function SideJob({chatId,ordinary=false,embedded,inApp}:{chatId:string;ordinary?:boolean;embedded?:{close:()=>void;select:()=>void;workspace:(view:WorkspaceView)=>void;plugins:()=>void;sideChat:()=>void;
 /** Opens one of this chat's agents in the main window's Workspace panel. */agent?:(id:string)=>void;
 /** A chat in a pane of the main window uses that window's Workspace panel: whether it is open on this chat, and its switch. */panelOpen?:boolean;togglePanel?:()=>void};
 /** The chat an app's own window shows (app-window.tsx): that window names itself, and `terminal` rises when the list asks for this chat's terminal. */inApp?:{terminal:number}}){
 const usageId=useId(),viewMode=useChatView(chatId);
 const [details,setDetails]=useState(false),[modelsOpen,setModelsOpen]=useState(false);

 const [state,setState]=useState(empty),[draft,setDraft]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),composer=useRef<HTMLTextAreaElement>(null),draftEdits=useRef(0),[attaching,setAttaching]=useState(false),loaded=useRef(false),scroll=useRef<HTMLDivElement>(null);
 // workspaceSections: the Workspace panel shows its sections; false while one of its tools is open in their place.
 const [workspace,setWorkspace]=useState(false),[workspaceView,setWorkspaceView]=useState<WorkspaceView>('files'),[workspaceSections,setWorkspaceSections]=useState(true),[terminalRequest,setTerminalRequest]=useState(0),[fileRequest,setFileRequest]=useState<FileRequest|null>(null);
 const chat=state.chats.find(c=>c.id===chatId)||state.jobChats?.find(c=>c.id===chatId),turns=useMemo(()=>state.turns.filter(t=>t.chatId===chatId),[state.turns,chatId]),current=turns.at(-1),parent=state.turns.find(t=>t.id===chat?.groupTurnId),working=ordinary?turns.some(t=>activeStates.has(t.status)):current&&activeStates.has(current.status),groupActive=parent&&activeStates.has(parent.status),sendNowOn=ordinary&&!!(chat?.sendNow??state.sendNowDefault);
 useEffect(()=>{if(chat?.draftRevision){draftEdits.current++;setDraft(chat.draft);}},[chat?.draftRevision]);
 // An agent opens in place in the Workspace panel: this window's, or the main window's for a chat in one of its panes.
 const [agentRequest,setAgentRequest]=useState<{id:string;n:number}|null>(null);
 function showAgent(id:string){if(embedded){embedded.agent?.(id);return;}setWorkspaceSections(true);setWorkspace(true);setAgentRequest(previous=>({id,n:(previous?.n||0)+1}));}
 async function call(method:string,args?:any){if(embedded&&method==='openMainChat'){embedded.select();return;}if(ordinary&&method==='openJob'&&state.turns.some(turn=>turn.id===args?.id&&turn.automatic?.kind==='agent')&&!state.agentWindows?.includes(args.id)){showAgent(args.id);return;}try{setError('');return await api.invoke(method,args);}catch(error){setError(errorText(error));throw error;}}
 useEffect(()=>{const receive=(next:Snapshot)=>{const owner=next.chats.find(c=>c.id===chatId)||next.jobChats?.find(c=>c.id===chatId);if(owner&&!loaded.current){loaded.current=true;setDraft(owner.draft);}setState(previous=>stabilize(previous,next));};const stop=subscribeState(receive,updates=>setState(state=>applyTurnStream(state,updates)));void api.invoke('state',{window:true,chatId,rev:heldRevision()}).then(takeState).catch(()=>{});return stop;},[chatId]);
 const follow=useFollowOutput(scroll,[state.turns,state.tools,state.approvals]);
 useMessageReference(chatId,turns,scroll,follow.onScroll);
 useEffect(()=>watchLook(),[]);
 useWindowTitle(!embedded&&!inApp&&(ordinary?chat?.title:current&&modelLabel(current.model,state.claude?.models)));
 useEffect(()=>ordinary&&!embedded?api.onOpenFile(request=>{setFileRequest(request);setWorkspaceView('files');setWorkspaceSections(false);setWorkspace(true);}):undefined,[ordinary]);
 async function openSideChat(){if(embedded){embedded.sideChat();return;}try{await call('sideChatOpen',{chatId});}catch{}}
 // Plan and Tasks are sections of the panel; the other four buttons open their tool.
 async function openWorkspace(view:WorkspaceView){if(embedded){embedded.workspace(view);return;}setWorkspaceView(view);setWorkspaceSections(view==='plan'||view==='tasks');setWorkspace(true);if(view==='terminal'&&state.defaultFolder){try{const rows=await call('terminalList',{chatId});if(!rows.length)await call('terminalOpen',{chatId});setTerminalRequest(value=>value+1);}catch{}}}
 // In an app's own window, Open in terminal on a row of the list: once this chat has loaded, each ask opens its terminal.
 const terminalAsked=useRef(0);
 useEffect(()=>{if(inApp?.terminal&&inApp.terminal!==terminalAsked.current&&chat){terminalAsked.current=inApp.terminal;void openWorkspace('terminal');}},[inApp?.terminal,!!chat]);
 useEffect(()=>{if(embedded)return;const key=(event:KeyboardEvent)=>{if(!event.defaultPrevented&&!document.querySelector('dialog[open]')&&event.ctrlKey&&!event.altKey&&!event.metaKey&&(event.code==='KeyO'||ordinary&&['Backquote','Semicolon'].includes(event.code))){event.preventDefault();if(event.code==='KeyO')cycleChatView(chatId);else if(event.code==='Semicolon')void openSideChat();else void openWorkspace('terminal');}};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);},[ordinary,state.defaultFolder]);
 const sending=useRef(false),rowCall=useStable(call),index=useMemo(()=>rowIndex(state),[state.turns,state.tools,state.approvals,state.background]);
 const drafts=useDraftSaver((id,text)=>void call('draft',{chatId:id,text}).catch(()=>{}));
 function writeDraft(text:string){draftEdits.current++;setDraft(text);drafts.queue(chatId,text);}
 const modelsWait=useModelsWait(state,setError,()=>void correct(),()=>void call('openConnections').catch(()=>{}));
 async function correct(queue=true){if(sending.current||(!draft.trim()&&!(ordinary&&chat?.attachments?.length))||busy)return;if(ordinary&&modelsWait(draft))return;drafts.flush();const edits=draftEdits.current;sending.current=true;setBusy(true);try{await call(ordinary?(sendsNow(draft,!!working,sendNowOn,!queue)?'correctGroup':'submit'):'correctJob',{id:crypto.randomUUID(),chatId,text:draft,queue});if(edits===draftEdits.current)setDraft('');}catch{}finally{sending.current=false;setBusy(false);}}
 async function attach(files:File[]){
  if(busy||!chat)return;setBusy(true);setAttaching(true);
  try{for(const file of files){if(file.size>25*1024*1024)throw Error('Choose files up to 25 MB.');await call('attachmentAdd',{chatId,name:file.name,bytes:new Uint8Array(await file.arrayBuffer())});}}catch(error){setError(errorText(error));}finally{setBusy(false);setAttaching(false);}
 }
 const share=useShare(state,call,chatId);
 // The chat's controls inside the message box, and the Workspace switch in its title bar (a chat window has its own
 // panel; a pane of the main window uses that window's).
 const dock=ordinary?chatDock({state,chat,chatId,turns:state.turns.filter(t=>t.chatId===chatId||state.chats.find(c=>c.id===t.chatId)?.parentChatId===chatId),call,usageId,details,setDetails,refreshUsage:async()=>{await call('refreshUsage');},openConnections:()=>void call('openConnections')}):null;
 const panelOpen=embedded?!!embedded.panelOpen:workspace;
 if(!embedded&&workspace)markWorkspaceSeen(chatId,false);
 useEffect(()=>{if(embedded||!workspace)return;return()=>markWorkspaceSeen(chatId);},[workspace,chatId]);
 const news=useMemo(()=>!ordinary||panelOpen?'':newsText(workspaceNews(state,chatId,workspaceSeen(chatId))),[state.tools,state.turns,chatId,panelOpen,ordinary]);
 return <ChatViewContext.Provider value={viewMode}>{share.element}<div data-view-mode={viewMode} className={ordinary?"chat-window-shell":"job-window-shell"}><main className="side-job" onDragOver={event=>{if(ordinary&&event.dataTransfer.types.includes('Files'))event.preventDefault();}} onDrop={event=>{if(ordinary&&event.dataTransfer.files.length){event.preventDefault();void attach(Array.from(event.dataTransfer.files));}}}><PaneHeader className="job-titlebar">{ordinary&&!inApp&&<ChatTitleMark state={state} chatId={chatId}/>}<strong>{ordinary?chat?.title||'Chat':current?modelLabel(current.model,state.claude?.models):'Model job'}</strong><span role="status">{current?statusText(current.status):chat?'Ready':'Loading'}</span>{embedded&&!ordinary&&<PaneMore/>}{!embedded&&<button aria-label={ordinary?"Minimize chat window":"Minimize job window"} onClick={()=>void call('window',{action:'minimize'})}>−</button>}<button className={current?.status==='completed'?'job-finished':''} aria-label={embedded?(ordinary?"Close split chat":"Close job pane"):ordinary?"Close chat window":"Close job window"} title="Close this view; work keeps running" onClick={()=>embedded?embedded.close():void call('window',{action:'close'})}>×</button></PaneHeader>
  <div className="job-parent">{embedded&&!ordinary?<button onClick={()=>{if(current)void call('openJob',{id:current.id}).then(()=>embedded.close()).catch(()=>{});}}>Pop out ↗</button>:<button onClick={()=>void call(ordinary?'openMainChat':'openParent',{chatId})}>↗ {chat?.title||'Main chat'}</button>}{!ordinary&&<ChatViewSelect chatId={chatId}/>}{!ordinary&&working&&<button onClick={()=>void call('stop',{chatId})}>Stop job</button>}</div>
  {ordinary&&<ArchivedNotice chat={chat} call={call}/>}
  {ordinary&&<SideChatNotice state={state} chat={chat} call={call}/>}{ordinary&&<HandoverNotice state={state} chat={chat} call={call} closed={embedded?.close}/>}
  {ordinary&&<GoalPanel chatId={chatId} goal={state.goals?.find(goal=>goal.id===chatId)} busy={!!working} call={call}/>}
  {ordinary&&<div className="chat-window-actions"><ChatActions chatId={chatId} shortcuts={!embedded} handoff={()=>void startHandoff(call,chatId).catch(()=>{})} artwork={artworkAction(state,chat,draft,!!chat?.archived,text=>{writeDraft(text);drafts.flush();composer.current?.focus();})}/><VoiceLineMark apps={state.savedApps} call={call}/><WorkspaceSwitch open={panelOpen} news={news} toggle={()=>{if(embedded){embedded.togglePanel?.();return;}setWorkspaceSections(true);setWorkspace(open=>!open);}}/></div>}
  {/* Under the row of the chat's buttons, so the pills never lie over the Workspace switch. */}
  {ordinary&&<AgentPills state={state} chatId={chatId} call={call} openAgent={showAgent} folded={panelOpen}/>}
  <div className="transcript" ref={scroll} onScroll={follow.onScroll}><div className="messages">{turns.filter(t=>!isJoinedTurn(t,turns)).map(t=><article className="turn" key={t.id} data-turn-id={t.id} tabIndex={-1} data-status={t.status} onContextMenu={share.open(t)}>{ordinary?<PromptRow t={t} turns={turns} call={call}/>:t.automatic?<div className="hint">{t.automatic?.kind==='agent'?'Agent · '+t.automatic.description:'Background update'}</div>:<div className="user-message"><HandoffOrigin turn={t}/><Markdown message text={t.prompt} turnId={t.id}/>{t.attachments?.length?<div className="attachments sent-attachments">{t.attachments.map(item=>item.kind==='image'?<AttachmentImage key={item.id} item={item} chatId={t.chatId}/>:<ChatFilesButton className="attachment" key={item.id} chatId={t.chatId} id={"upload:"+item.id}>{item.name}</ChatFilesButton>)}</div>:null}{t.status==='queued'&&!t.automatic&&<button className="queued-cancel" aria-label="Cancel queued message" title="Cancel queued message" onClick={()=>void call('cancelQueued',{id:t.id}).catch(()=>{})}>×</button>}</div>}{!(ordinary&&waitsItsTurn(t))&&<TurnRow state={state} t={t} call={rowCall} pool={chat?.pool||[]} chatId={chatId} addModel={ordinary?()=>setModelsOpen(true):undefined} index={index}/>}<SideAnswerRows state={state} turnId={t.id}/>{!waitsItsTurn(t)&&share.actions(t)}</article>)}</div></div>

  {ordinary?<ChatBottom className="chat-window-composer" state={state} chat={chat} chatId={chatId} turns={turns} scroller={scroll} call={call} error={error} dismiss={()=>setError('')} draft={draft} connections={()=>void call('openConnections').catch(()=>{})} notes={dock?.note} box={{voice:()=>void call('voiceOpen',{chatId}),dictationChat:chatId,inputRef:composer,disabled:!chat||!!chat.archived,busy,working:!!working,change:text=>writeDraft(text),submit:()=>void correct(),other:{label:sendNowOn?'Wait its turn':'Send now',run:()=>void correct(false)},stop:()=>void call('stop',{chatId}),plugins:()=>embedded?embedded.plugins():void call('openPlugins').catch(()=>{}),attaching,attach:files=>void attach(files),remove:id=>void call('attachmentRemove',{chatId,id}),left:dock?.left,right:dock?.right,sideChat:chat&&!chat.sideSourceId?()=>void openSideChat():undefined,addModel:chat?()=>setModelsOpen(true):undefined}} correction={!!working&&(!!draft.trim()||!!chat?.attachments?.length)} sendNowOn={sendNowOn} under={<div className="side-model-controls">{dock?.under}{modelsOpen&&<SettingsDialog page="chat-models" select={()=>{}} closeLabel="Close chat models" close={()=>setModelsOpen(false)}><ModelPool state={state} chatId={chatId} call={call} connections={()=>{setModelsOpen(false);void call('openConnections');}}/>{error&&<p className="error">{error}</p>}</SettingsDialog>}</div>}/>:<div className="job-correction">{error&&<div className="error" role="alert">{error}</div>}<textarea disabled={!chat} aria-label={ordinary?"Message":"Job correction"} placeholder={ordinary?"Message…":"Correction for this model…"} onKeyDown={event=>{if(ordinary&&!event.nativeEvent.isComposing&&event.key==='Enter'&&!event.shiftKey){event.preventDefault();void correct();}}} value={draft} onChange={event=>{draftEdits.current++;setDraft(event.target.value);drafts.queue(chatId,event.target.value);}}/><div><span>{ordinary?'Send continues this chat. Closing the window keeps work running.':groupActive?'Corrections stop this run and start a new one with its saved context.':'This group has finished. Continue in the main chat.'}</span><button disabled={(ordinary?!!chat?.archived:!groupActive)||busy||!draft.trim()} onClick={()=>void correct(ordinary)}>{ordinary?working?'Queue message':'Send':working?'Stop and send correction':'Send correction'}</button></div></div>}
 </main>{ordinary&&!embedded&&<WorkspacePanel state={state} agentRequest={agentRequest} requests={turn=><TurnRequests state={state} t={turn} call={call}/>} sections={workspaceSections} setSections={setWorkspaceSections} activity={chatActivity(state,chatId)} fileRequest={fileRequest} theme={localStorage.getItem('theme')||'dark'} chatId={chatId} root={state.defaultFolder||null} visible={workspace} view={workspaceView} setView={setWorkspaceView} onHide={()=>setWorkspace(false)} call={(method,args)=>api.invoke(method,args)} terminalRequest={terminalRequest}/>}</div></ChatViewContext.Provider>;
}
function ProjectSettings({call,chatId}:{call:(method:string,args?:any)=>Promise<any>;chatId:string}){
  const [review,setReview]=useState<any>(null);
  async function inspect(){try{setReview(await call('projectTrustReview',{chatId}));}catch{}}
  async function save(enabled:boolean){try{await call('projectTrust',{hash:review.hash,enabled,chatId});await inspect();}catch{}}
  return <section className="settings-card"><h3>Project settings</h3><p>Claude project settings stay off until you review their hook commands and access settings.</p><button onClick={()=>void inspect()}>Review project settings</button>{review&&<div className="trust-review"><p><code>{review.folder}</code></p><p>{review.trusted?'Trusted':'Project settings are off'}{review.reviewEveryRun?' · Hook commands need review for each run.':''}</p>{review.error?<p className="error">{review.error}</p>:<><pre>{JSON.stringify({commands:review.commands,settings:review.settings,agents:review.agents,skills:review.skills,warnings:review.warnings,scripts:review.files.map((file:any)=>file.path)},null,2)}</pre><p>Hooks can run commands with your account’s access.</p><button className="primary" onClick={()=>void save(!review.trusted)}>{review.trusted?'Turn project settings off':'Trust these project settings'}</button></>}</div>}</section>;
}
// In the setup wizard the picker and MCP parts are hidden; `only` shows one supplier's row (the Jev step).
function Connections({state,call,open,setup,only}:{state:Snapshot;call:(method:string,args?:any)=>Promise<any>;open?:string;setup?:boolean;only?:string}){
  const [supplier,setSupplier]=useState(''),[key,setKey]=useState(''),[busy,setBusy]=useState(false);
  const codexBusy=!!state.codex?.login||['Starting sign-in…','Signing out…'].includes(state.codex?.status||'');
  const [jevKey,setJevKey]=useState(''),[summaryModel,setSummaryModel]=useState(state.jev?.summaryModel||'deepseek-flash'),[confidence,setConfidence]=useState(state.jev?.confidence??0.7),[timeoutMs,setTimeoutMs]=useState(state.jev?.timeoutMs??500);
  const [shown,setShown]=useState<string[]>(only?[only]:setup?['deepseek','openai']:['deepseek','openai','anthropic','typesafe']);
  const panels=useRef<Record<string,HTMLDetailsElement|null>>({});
  async function save(){setBusy(true);try{await call('saveKey',{key});setKey('');}catch{/* The calling view shows the error. */}finally{setBusy(false);}}
  function choose(value:string){setSupplier(value);if(!shown.includes(value))setShown([...shown,value]);requestAnimationFrame(()=>{const panel=panels.current[value];if(panel){panel.open=true;panel.querySelector('summary')?.focus();}});}
  // Security's Replace key opens that supplier's row here.
  useEffect(()=>{if((only||open)&&!isPicker(only||open))choose((only||open)!);},[open,only]);
  return <section className="connections"><h3>{only==='typesafe'?'Jev':setup?'Connections':'Suppliers'}</h3>
    {!only&&<div className="connection-field"><span>Supplier</span><ChoiceMenu label="Connection supplier" value={supplier} options={{"":"Choose a supplier…",deepseek:"DeepSeek",openai:"OpenAI",anthropic:"Anthropic",typesafe:"TypeSafe · Jev",...Object.fromEntries(Object.entries(apiSuppliers).map(([id,info])=>[id,info.name]))}} onChange={choose}/></div>}
    {shown.includes('deepseek')&&<details className="supplier-pill" ref={element=>{panels.current.deepseek=element;}} open={!state.connected&&!state.codex?.connected&&!state.claude?.connected&&!state.apiProviders?.some(row=>row.connected)&&supplier!=='openai'}><summary><SupplierDot connected={state.connected} status={state.providerStatus}/><VendorIcon id="deepseek"/><strong>DeepSeek</strong><span>{state.connected?state.providerStatus:'Not connected'}</span><span className="supplier-chevron">⌄</span></summary><div className="supplier-settings">
      <p>Connect an account with prepaid API credit. Automatic recharge and paid overage are set in your provider’s billing settings.</p>
      <label>API key<input aria-label="DeepSeek API key" type="password" autoComplete="off" value={key} onChange={event=>setKey(event.target.value)} placeholder={state.connected?'Enter a replacement key':'Paste your DeepSeek API key'}/></label>
      <div className="actions"><button className="primary" disabled={!key.trim()||busy} onClick={()=>void save()}>{busy?'Connecting…':'Save connection'}</button>{state.connected&&<button onClick={()=>void call('checkAccount')}>Check connection</button>}<button onClick={()=>void call('link',{kind:'keys'})}>Get API key ↗</button><button onClick={()=>void call('link',{kind:'billing'})}>Billing settings ↗</button></div>
      <p className="hint">Saved in Windows Credential Manager. Setup makes a free account check.</p>{state.connected&&<><p>Model: DeepSeek · Credit remaining: {state.balance||'unavailable'}</p></>}
    </div></details>}
    {shown.includes('openai')&&<details className="supplier-pill" ref={element=>{panels.current.openai=element;}}><summary><SupplierDot connected={state.codex?.connected} status={state.codex?.status}/><VendorIcon id="openai"/><strong>OpenAI</strong><span>{state.codex?.status||'Not connected'}</span><span className="supplier-chevron">⌄</span></summary><div className="supplier-settings">
      <p>Use your ChatGPT subscription. Credits are bought in your ChatGPT usage settings and take over when the plan limit is reached.</p>
      <div className="actions"><button className="primary" disabled={codexBusy} onClick={()=>void call('codexLogin')}>{state.codex?.connected?'Switch account':'Sign in with ChatGPT'}</button>{state.codex?.connected&&<><button disabled={codexBusy} onClick={()=>void call('codexCheck')}>Check connection</button><button disabled={codexBusy} onClick={()=>void call('codexDisconnect')}>Sign out</button></>}</div>
      {state.codex?.login&&<div className="device-signin"><p>Open the sign-in page and enter this code:</p><code>{state.codex.login.code}</code><div className="actions"><button className="primary" onClick={()=>void call('codexOpen')}>Open sign-in page ↗</button><button onClick={()=>void call('codexCancel')}>Cancel sign-in</button></div><p className="hint">If OpenAI asks you to enable device-code sign-in, enable it in ChatGPT Security Settings, then cancel here and start sign-in again.</p></div>}
      {state.codex?.connected&&<><p>{state.codex.plan?state.codex.plan+' plan':'ChatGPT subscription'} · Usage windows {state.codex.windows?.length?'':'unavailable'}</p>{state.codex.windows?.map(window=><p key={window.label}>{window.label}: {window.usedPercent==null?'unavailable':window.usedPercent+'% used'}{window.resetAt?' · Resets '+new Date(window.resetAt).toLocaleString():''}</p>)}
</>}
      <p className="hint">Sign-in is saved encrypted in this app. Sign out removes it from Tris and keeps your chats. To switch accounts, choose the other account on the sign-in page; use a private browser window if it keeps choosing the previous account.</p>
    </div></details>}
    {shown.includes('anthropic')&&<details className="supplier-pill" ref={element=>{panels.current.anthropic=element;}}><summary><SupplierDot connected={state.claude?.connected} status={state.claude?.status}/><VendorIcon id="anthropic"/><strong>Anthropic</strong><span>{state.claude?.status||'Not checked'}</span><span className="supplier-chevron">⌄</span></summary><div className="supplier-settings"><ClaudeConnection state={state} call={call}/></div></details>}
    {shown.includes('typesafe')&&<details className="supplier-pill" ref={element=>{panels.current.typesafe=element;}}><summary><SupplierDot connected={state.jev?.connected} status={state.jev?.status}/><VendorIcon id="typesafe"/><strong>TypeSafe · Jev</strong><span>{state.jev?.status||'Not connected'}</span><span className="supplier-chevron">⌄</span></summary><div className="supplier-settings">
      <p>Jev chooses the answering model. Your summary model prepares a short description of the task; Jev receives that summary, model choices and account availability.</p>
      {/* Connecting Jev does not switch picking on (Koan 2026-12-24: off unless he chooses it), so the panel says which it is. */}
      {state.jev?.connected&&!(state.decisionEngine?.on&&state.decisionEngine.selected==='jev')&&<p className="hint">Jev is connected but is not picking: each chat answers with its own model. <button onClick={()=>void call('decisionEngine',{engine:'jev'}).catch(()=>{})}>Let Jev pick</button></p>}
      <label>API key<input aria-label="Jev API key" type="password" autoComplete="off" value={jevKey} onChange={event=>setJevKey(event.target.value)}/></label>
      <div className="connection-field"><span>Summary model</span><ChoiceMenu label="Routing summary model" value={summaryModel} options={Object.fromEntries((state.availableModels||[]).map(model=>[model,modelLabel(model,state.claude?.models)]))} onChange={setSummaryModel}/></div>
      <label>Ask below confidence<input aria-label="Jev confidence threshold" type="number" min="0" max="1" step="0.05" value={confidence} onChange={event=>setConfidence(Number(event.target.value))}/></label>
      <label>Decision timeout (ms)<input aria-label="Jev timeout" type="number" min="100" max="10000" step="100" value={timeoutMs} onChange={event=>setTimeoutMs(Number(event.target.value))}/></label>
      <div className="actions"><button className="primary" disabled={(!jevKey.trim()&&!state.jev?.connected)||busy} onClick={()=>{setBusy(true);void call('jevSave',{key:jevKey,summaryModel,confidence,timeoutMs}).then(()=>setJevKey('')).catch(()=>{}).finally(()=>setBusy(false));}}>{state.jev?.connected?'Save Jev settings':'Save Jev connection'}</button>{state.jev?.connected&&<><button onClick={()=>void call('jevCheck')}>Check Jev connection</button><button onClick={()=>void call('jevRetry')}>Try Jev on next message</button><button onClick={()=>void call('jevDisconnect')}>Disconnect Jev</button></>}<button onClick={()=>void call('link',{kind:'jev'})}>Get Jev key ↗</button></div>
      <p className="hint">Saved in Windows Credential Manager. Connecting only lists available models. Summaries and routing use your account allowances when you send a message. Automatic recharge and paid overage are set at the provider. The 500 ms starting timeout and confidence setting need calibration with your account.</p>
    </div></details>}
    {Object.entries(apiSuppliers).filter(([id])=>shown.includes(id)||!only&&state.apiProviders?.some(row=>row.provider===id&&row.connected)).map(([id,info])=><details className="supplier-pill" key={id} ref={element=>{panels.current[id]=element;}}><summary><SupplierDot connected={state.apiProviders?.find(row=>row.provider===id)?.connected} status={state.apiProviders?.find(row=>row.provider===id)?.status}/><VendorIcon id={id}/><strong>{info.name}</strong><span>{state.apiProviders?.find(row=>row.provider===id)?.status||'Not connected'}</span><span className="supplier-chevron">⌄</span></summary><ApiConnectionSettings provider={id} connection={state.apiProviders?.find(row=>row.provider===id)} call={call}/></details>)}
    {!setup&&<><DecisionSettings state={state} call={call} open={isPicker(open)?open:undefined}/><SideAnswerSettings state={state} call={call}/></>}
  </section>;
}
function App(){
  const usageId=useId(),[layoutReady,setLayoutReady]=useState(false),[customLayout,setCustomLayout]=useState<LayoutNode|null>(null);
  const workspaceComment=useRef({dirty:false,owner:''});
  // An agent opens in the Workspace panel of its chat: which one was asked for, counted so the same one opens again.
  const [agentRequest,setAgentRequest]=useState<{id:string;n:number}|null>(null);
  const [extraChats,setExtraChats]=useState<string[]>([]),[splitId,setSplitId]=useState(''),[splitDirection,setSplitDirection]=useState<'row'|'column'>('row'),[splitSize,setSplitSize]=useState(50),[focusedChat,setFocusedChat]=useState(''),[workspaceOwner,setWorkspaceOwner]=useState('');
  const [fileRequest,setFileRequest]=useState<FileRequest|null>(null),[detachedViews,setDetachedViews]=useState<WorkspaceView[]>([]);
  useEffect(()=>api.onOpenFile(request=>{if(workspaceComment.current.dirty&&request.chatId!==workspaceComment.current.owner){setError('Save or cancel the line comment before switching chats.');return;}setFileRequest(request);setWorkspaceOwner(request.chatId||'');setWorkspaceView('files');setWorkspaceSections(false);setWorkspace(true);setSettings(false);}),[]);
  // workspaceSections: the Workspace panel shows its sections; false while one of its tools is open in their place.
  const [workspace,setWorkspace]=useState(false),[workspaceView,setWorkspaceView]=useState<WorkspaceView>('files'),[workspaceSections,setWorkspaceSections]=useState(true),[terminalRequest,setTerminalRequest]=useState(0);
  const [appId,setAppId]=useState<string|null>(null),[appPage,setAppPage]=useState(false),[appRename,setAppRename]=useState(0),[appOpened,setAppOpened]=useState(0);
  const [state,setState]=useState(empty),[chatId,setChat]=useState(''),[draft,setDraft]=useState(''),[updateClosed,setUpdateClosed]=useState(false),[settings,setSettings]=useState<false|'general'|'memory'|'models'|'chat-models'|'connections'|'subscriptions'|'plugins'|'mcp'|'skills'|'always-on'|'security'|'publishing'|'browser'|'remote'|'routines'|'voice'|'images'|'sharing'|'updates'>(false),[openSupplier,setOpenSupplier]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[details,setDetails]=useState(false);
  const editorRevision=useRef(0),selectionRequest=useRef(0),selectChat=useRef<(id:string)=>void>(()=>{}),[selecting,setSelecting]=useState(false);
  const viewMode=useChatView(chatId);
  const [artFont,setArtFont]=useState(()=>{const saved=localStorage.getItem('welcome-font');return saved&&artFontNames.includes(saved)?saved:defaultArtFont;});
  // Drawn while the app opens, so the first new chat shows it at once.
  useEffect(()=>{void loadArt(artFont);},[artFont]);
  const [attaching,setAttaching]=useState(false);
  const [theme,setTheme]=useState(localStorage.getItem('theme')||'dark'),[edges,setEdges]=useState(localStorage.getItem('look-edges')==='1'),[wash,setWash]=useState(localStorage.getItem('look-wash')==='1'),[textSize,setTextSize]=useState(savedTextSize),[font,setFont]=useState(savedFont),[installedFonts,setInstalledFonts]=useState<string[]>();
  const scroller=useRef<HTMLDivElement>(null),composer=useRef<HTMLTextAreaElement>(null);
  const offeredSetup=useRef(false);
  const popped=!!state.chatWindows?.includes(chatId),inSplit=splitId===chatId||extraChats.includes(chatId),otherEditor=popped||inSplit;
  const chat=state.chats.find(c=>c.id===chatId),project=state.projects.find(p=>p.id===chat?.projectId);
  useEffect(()=>{if(chat?.draftRevision){editorRevision.current++;setDraft(chat.draft);}},[chat?.draftRevision]);
  const pool=chat?.pool||['deepseek-flash'];
  const connected=suppliersConnected(state);
  const connectionStatus=state.availableModels?.length?'Connected':connected?'Check connections':'Not connected';
  const turns=useMemo(()=>state.turns.filter(t=>t.chatId===chatId),[state.turns,chatId]);
  const chatTurns=useMemo(()=>{const jobs=new Set(turns.flatMap(parent=>parent.jobs||[]));return state.turns.filter(t=>t.chatId===chatId||jobs.has(t.id));},[state.turns,turns,chatId]);
  const working=turns.some(t=>['running','waiting','dispatching','stopping'].includes(t.status));
  // The chat's Send now switch; a chat that has not set its own follows the start value in Settings › General.
  const sendNowOn=!!(chat?.sendNow??state.sendNowDefault);
  async function call(method:string,args?:any){if(method==='openJob'&&state.turns.some(turn=>turn.id===args?.id&&turn.automatic?.kind==='agent')&&!state.agentWindows?.includes(args.id)){openAgent(args.id);return;}if(method==='openJob'&&args?.id&&!state.turns.some(turn=>turn.id===args.id&&turn.automatic?.kind==='agent')&&!state.jobWindows?.includes(state.turns.find(turn=>turn.id===args.id)?.chatId||'')){dockJob(args.id);return;}try{setError('');const result=await api.invoke(method,args);if(method==='handoverStart')void openSplit(args.chatId);if(method==='handoverClose'&&splitId&&[result?.oldChatId,result?.newChatId].includes(splitId))void closeSplit();return result;}catch(e){setError(errorText(e));throw e;}}
  async function openWorkspace(view:WorkspaceView,owner=chatId){if(workspaceComment.current.dirty&&owner!==workspaceComment.current.owner){setError('Save or cancel the line comment before switching chats.');return;}if(state.workspaceWindows?.includes(view)){await call('workspaceWindowOpen',{view,chatId:owner});return;}setWorkspaceOwner(owner);setWorkspaceView(view);setWorkspaceSections((view==='plan'||view==='tasks')&&!detachedViews.includes(view));setWorkspace(true);revealPane(detachedViews.includes(view)?'workspace:'+view:'workspace');if(view==='terminal'&&owner&&state.defaultFolder){try{const rows=await call('terminalList',{chatId:owner});if(!rows.length)await call('terminalOpen',{chatId:owner});setTerminalRequest(value=>value+1);}catch{}}}
  // The title bar's Workspace switch (Koan 2026-11-19): it opens the panel on its sections for that chat, or closes
  // it. While the panel is open on a chat nothing in it is news; what happens after it closes is.
  const panelChat=workspace?workspaceOwner||chatId:'';
  if(panelChat)markWorkspaceSeen(panelChat,false);
  useEffect(()=>{if(!panelChat)return;return()=>markWorkspaceSeen(panelChat);},[panelChat]);
  function toggleWorkspace(owner=chatId){if(workspace&&(workspaceOwner||chatId)===owner){setWorkspace(false);return;}if(workspaceComment.current.dirty&&owner!==workspaceComment.current.owner){setError('Save or cancel the line comment before switching chats.');return;}setWorkspaceOwner(owner);setWorkspaceSections(true);setWorkspace(true);revealPane('workspace');}
  const workspaceNote=useMemo(()=>!chatId||panelChat===chatId?'':newsText(workspaceNews(state,chatId,workspaceSeen(chatId))),[state.tools,state.turns,chatId,panelChat]);
  useEffect(()=>{const key=(event:KeyboardEvent)=>{if(!event.defaultPrevented&&!document.querySelector('dialog[open]')&&event.ctrlKey&&!event.altKey&&!event.metaKey&&['Backquote','KeyO','Semicolon'].includes(event.code)&&!settings){event.preventDefault();if(event.code==='KeyO')cycleChatView(focusedChat||chatId);else if(event.code==='Semicolon')void openSideChat(focusedChat||chatId);else void openWorkspace('terminal',focusedChat||chatId);}};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);},[chatId,focusedChat,state.defaultFolder,settings]);
  async function refreshUsage(){await Promise.allSettled([...(state.apiProviders||[]).filter(row=>row.connected).map(row=>call('apiCheck',{provider:row.provider})),...(state.connected?[call('checkAccount')]:[]),...(state.codex?.connected?[call('codexCheck')]:[]),...(state.claude?.connected?[call('claudeCheck')]:[])]);}
  // LAG 2026-11-09: the main process pushes this window the changes since the state it holds (app/state-delta.ts). The
  // window's one state lives in app/state-feed.ts, which merges each push or 'state' answer and hands the whole state
  // to every part following it (this app, split and embedded chats, agent panes). A draft being typed or a streamed
  // reply patches this copy until the next state arrives.
  const patch=(change:(previous:Snapshot)=>Snapshot)=>setState(change);
  useEffect(()=>{let initial=true;const receive=(next:Snapshot)=>{if(initial){initial=false;const saved=readChatLayout(next.chatLayout?JSON.stringify(next.chatLayout):localStorage.getItem('chat-layout')||JSON.stringify({direction:localStorage.getItem('split-direction')}));setChat(saved.chatId);setSplitId(saved.splitId);setSplitDirection(saved.direction);setSplitSize(saved.size);setDraft(next.chats.find(c=>c.id===saved.chatId)?.draft||'');const restored=readTree(next.paneLayout,id=>{const pane=paneKind(id);return pane?.kind==='main'||pane?.kind==='workspace'||pane?.kind==='workspaceView'||pane?.kind==='chat'&&next.chats.some(c=>c.id===pane.id)&&!next.chatWindows?.includes(pane.id)||pane?.kind==='job'&&!!next.jobChats?.some(c=>c.id===pane.id)&&!next.jobWindows?.includes(pane.id);});setCustomLayout(restored);if(restored){setExtraChats(allPaneIds(restored).flatMap(id=>{const pane=paneKind(id);return pane?.kind==='chat'&&pane.id!==saved.splitId?[pane.id]:[];}));setDetachedViews(allPaneIds(restored).flatMap(id=>{const pane=paneKind(id);return pane?.kind==='workspaceView'?[pane.view]:[];}));setDocked(allPaneIds(restored).filter(id=>paneKind(id)?.kind==='job').map(id=>id.slice(4)));const workspace=readPaneWorkspace(next.paneWorkspace);setWorkspace(workspace.visible);setWorkspaceView(workspace.view);setWorkspaceOwner(next.chats.some(chat=>chat.id===workspace.owner)?workspace.owner:saved.chatId);}}setState(previous=>stabilize(previous,next));setLayoutReady(true);};const stop=subscribeState(receive,updates=>patch(state=>applyTurnStream(state,updates)));void api.invoke('state',{window:true}).then(takeState).catch(()=>{});return stop;},[]);
  useEffect(()=>{if(layoutReady)void api.invoke('chatLayout',{chatId,splitId,direction:splitDirection,size:splitSize}).catch(()=>{});},[layoutReady,chatId,splitId,splitDirection,splitSize]);
  useEffect(()=>api.onOpenSettings(page=>setSettings(page)),[]);
  // Once the app says the update window is shut, the next time it opens shows again.
  useEffect(()=>{if(!state.updates?.show)setUpdateClosed(false);},[state.updates?.show]);
  useEffect(()=>api.onSelectChat(id=>{setSettings(false);selectChat.current(id);}),[]);
  useEffect(()=>{if(state.backend==='ready'&&!offeredSetup.current&&!state.wizard?.pending){offeredSetup.current=true;if(!connected&&!state.wizard?.show)setSettings('connections');}},[state.backend,connected,state.wizard?.show,state.wizard?.pending]);
  useEffect(()=>{
    if(!settings)return;
    const dialog=document.querySelector<HTMLElement>('.settings[role=dialog]');
    const elements=()=>Array.from(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select,textarea,summary')||[]).filter(element=>element.getClientRects().length>0);
    elements()[0]?.focus();
    const keydown=(e:KeyboardEvent)=>{if(e.key==='Escape'){setSettings(false);e.preventDefault();}if(e.key==='Tab'){const list=elements(),first=list[0],last=list.at(-1);if(e.shiftKey&&document.activeElement===first){last?.focus();e.preventDefault();}else if(!e.shiftKey&&document.activeElement===last){first?.focus();e.preventDefault();}}};
    document.addEventListener('keydown',keydown);return ()=>{document.removeEventListener('keydown',keydown);composer.current?.focus();};
  },[settings]);
  useEffect(()=>{localStorage.setItem('theme',theme);localStorage.setItem('look-edges',edges?'1':'0');localStorage.setItem('look-wash',wash?'1':'0');applyLook();const style=getComputedStyle(document.documentElement);window.desktop.titleBar?.(style.getPropertyValue('--side').trim(),style.getPropertyValue('--text').trim());},[theme,edges,wash]);
  useEffect(()=>{window.desktop.textSize(textSize);localStorage.setItem('text-size',String(textSize));},[textSize]);
  useEffect(()=>{localStorage.setItem('ui-font',font);document.documentElement.style.setProperty('--ui-font',JSON.stringify(font));},[font]);
  useEffect(()=>{if(settings&&!installedFonts)void call('fontFamilies').then(setInstalledFonts).catch(()=>setInstalledFonts([]));},[settings]);
  useEffect(()=>{if(!layoutReady||selecting)return;if(!state.chats.some(c=>c.id===chatId)){editorRevision.current++;const last=state.chats.filter(c=>!c.archived&&!c.sideSourceId).at(-1);setDraft(last?.draft||'');setChat(last?.id||'');}},[state.chats,chatId,layoutReady,selecting]);
  const follow=useFollowOutput(scroller,[state.turns,state.tools,chatId]);
  useMessageReference(chatId,turns,scroller,follow.onScroll);
  async function addProject(groupId?:string|null,forApp?:string){const revision=editorRevision.current;setAppPage(false);const id=await call('addProject',{groupId,appId:forApp||appId});if(id&&revision===editorRevision.current)selectChat.current(id);}
  useEffect(()=>{if(layoutReady&&!otherEditor){editorRevision.current++;setDraft(state.chats.find(c=>c.id===chatId)?.draft||'');}},[otherEditor,layoutReady]);
  const sending=useRef(false),rowCall=useStable(call),index=useMemo(()=>rowIndex(state),[state.turns,state.tools,state.approvals,state.background]);
  const drafts=useDraftSaver((id,text)=>void api.invoke('draft',{chatId:id,text}).catch(()=>{}),(id,text)=>patch(previous=>({...previous,chats:previous.chats.map(c=>c.id===id?{...c,draft:text}:c)})));
  function writeDraft(text:string){editorRevision.current++;setDraft(text);if(chatId)drafts.queue(chatId,text);}
  const modelsWait=useModelsWait(state,setError,()=>void submit(),()=>void call('wizardOpen',{step:'suppliers'}));
  async function submit(explicit?:boolean,queue=true){if(sending.current||otherEditor||!chat||(!draft.trim()&&!chat.attachments?.length)||busy)return;if(modelsWait(draft))return;drafts.flush();const text=draft,revision=editorRevision.current;sending.current=true;setBusy(true);try{await call(sendsNow(text,working,sendNowOn,!queue)?'correctGroup':'submit',{id:crypto.randomUUID(),chatId,text,...(explicit===undefined?{}:{selected:explicit})});if(revision===editorRevision.current)setDraft('');}catch{}finally{sending.current=false;setBusy(false);}}
  async function attach(files:File[]){
    if(otherEditor)return;if(!chat){setError('Start a chat before attaching files.');return;}if(busy){setError('Wait for the current files to finish preparing.');return;}const owner=chat.id;setBusy(true);setAttaching(true);
    try{for(const file of files){if(file.size>25*1024*1024)throw Error('Choose files up to 25 MB.');await call('attachmentAdd',{chatId:owner,name:file.name,bytes:new Uint8Array(await file.arrayBuffer())});}}catch(error){setError(errorText(error));}finally{setBusy(false);setAttaching(false);}
  }
  function choose(id:string){
    if(workspaceComment.current.dirty&&id!==workspaceComment.current.owner){setError('Save or cancel the line comment before switching chats.');return;}
    drafts.flush();const revision=++editorRevision.current,request=++selectionRequest.current;setSelecting(true);
    revealPane('main');setChat(id);setDraft(state.chats.find(c=>c.id===id)?.draft||'');setWorkspaceOwner(id);setAppPage(false);follow.toBottom();
    // Refresh drafts edited in other views, without replacing newer typing or a later selection.
    void api.invoke('state',{window:true,chatId:id,rev:heldRevision()}).then(next=>{takeState(next);if(revision!==editorRevision.current)return;setDraft(next.chats.find((c:Chat)=>c.id===id)?.draft||'');}).catch(error=>{if(revision===editorRevision.current)setError(errorText(error));}).finally(()=>{if(request===selectionRequest.current)setSelecting(false);});
  }
  selectChat.current=choose;
  async function openSideChat(owner=chatId){if(!owner)return;try{const id=await call('sideChatOpen',{chatId:owner});await openSplit(id);}catch{}}
  async function openSplit(id:string){if(extraChats.includes(id)){revealPane('chat:'+id);return;}if(state.chatWindows?.includes(id)){setError('Return this chat from its window before opening split view.');return;}takeState(await api.invoke('state',{window:true,chatId:id,rev:heldRevision()}));setSettings(false);setAppPage(false);setSplitId(id);}
  async function closeSplit(){takeState(await api.invoke('state',{window:true,rev:heldRevision()}));setSplitId('');}
  useEffect(()=>{localStorage.setItem('split-direction',splitDirection);},[splitDirection]);
  useEffect(()=>{if(layoutReady&&splitId&&(!state.chats.some(c=>c.id===splitId)||state.chatWindows?.includes(splitId)))setSplitId('');},[splitId,state.chats,state.chatWindows,layoutReady]);
  async function openPane(id:string){try{
    const next=await api.invoke('state',{window:true,chatId:id,rev:heldRevision()});takeState(next);if(next.chatWindows?.includes(id))throw Error('Return this chat from its window before opening a pane.');setSettings(false);setAppPage(false);
    if(id===splitId||extraChats.includes(id)){revealPane('chat:'+id);return;}
    const anchor=findGroupOfPane(paneLayout,'main');if(!anchor)return;setExtraChats(previous=>[...previous,id]);arrange(insertAtGroup(paneLayout,anchor.id,'chat:'+id,'right')||paneLayout);
  }catch(error){setError(errorText(error));}}
  // An agent opens in place in the Workspace panel (Koan's pick 2026-12-25: the Deck), on the chat it belongs to.
  const agentOwner=(id:string)=>{const turn=state.turns.find(row=>row.id===id),own=turn&&[...state.chats,...state.jobChats||[]].find(row=>row.id===turn.chatId);return own?.parentChatId||own?.id||chatId;};
  function openAgent(id:string,owner=agentOwner(id)){if(workspaceComment.current.dirty&&owner!==workspaceComment.current.owner){setError('Save or cancel the line comment before switching chats.');return;}setWorkspaceOwner(owner);setWorkspaceSections(true);setWorkspace(true);setAgentRequest(previous=>({id,n:(previous?.n||0)+1}));revealPane('workspace');}
  async function closePane(id:string){takeState(await api.invoke('state',{window:true,rev:heldRevision()}));setExtraChats(previous=>previous.filter(item=>item!==id));}
  useEffect(()=>{if(layoutReady)setExtraChats(previous=>{const next=previous.filter(id=>state.chats.some(chat=>chat.id===id)&&!state.chatWindows?.includes(id));return next.length===previous.length?previous:next;});},[layoutReady,state.chats,state.chatWindows]);
  useEffect(()=>{if(focusedChat!==chatId&&focusedChat!==splitId&&!extraChats.includes(focusedChat))setFocusedChat(chatId);},[focusedChat,chatId,splitId,extraChats]);
  // Models working at once dock as side-by-side panes in Thinking view; each stays until closed.
  const [docked,setDocked]=useState<string[]>([]),closedJobs=useRef(new Set<string>());
  const latestGroup=[...turns].reverse().find(t=>t.jobs?.length);
  const jobChatsOf=(group:Turn)=>[...new Set(group.jobs!.map(id=>state.turns.find(t=>t.id===id)?.chatId).filter((id):id is string=>!!id))];
  useEffect(()=>{if(!latestGroup||!activeStates.has(latestGroup.status))return;const fresh=jobChatsOf(latestGroup).filter(id=>!closedJobs.current.has(id)&&!docked.includes(id)&&!state.jobWindows?.includes(id));if(!fresh.length)return;for(const id of fresh)setChatView(id,'thinking');setDocked(previous=>[...new Set([...previous,...fresh])]);},[latestGroup?.id,latestGroup?.status,state.turns.length]);
  useEffect(()=>{if(state.jobWindows?.length)setDocked(previous=>previous.filter(id=>!state.jobWindows!.includes(id)));},[state.jobWindows?.join('|')]);
  const dockedHere=docked.filter(id=>(state.jobChats||[]).some(c=>c.id===id&&c.parentChatId===chatId)&&!state.jobWindows?.includes(id));
  function dockJob(turnId:string){const id=state.turns.find(t=>t.id===turnId)?.chatId;if(!id)return;closedJobs.current.delete(id);if(!docked.includes(id)){setChatView(id,'thinking');setDocked(previous=>[...previous,id]);}}
  function undockJob(id:string){closedJobs.current.add(id);setDocked(previous=>previous.filter(item=>item!==id));}
  const defaultTree=windowTree(splitId,splitDirection,splitSize,dockedHere,detachedViews,extraChats),paneLayout=customLayout?reconcileTree(customLayout,defaultTree):defaultTree;
  // The app is told the chat in focus (voice follows it) and every chat on screen here: this window's chat and each
  // chat whose pane is in front. A chat on screen raises no desktop notification.
  const shownChats=[chatId,splitId,...extraChats].filter(id=>{const pane=id===chatId?'main':'chat:'+id;return id&&findGroupOfPane(paneLayout,pane)?.active===pane;}).join('|');
  useEffect(()=>{const id=focusedChat||chatId;if(id)void api.invoke('voiceFocus',{chatId:id,shown:shownChats.split('|').filter(Boolean)}).catch(()=>{});},[focusedChat,chatId,shownChats]);
  function arrange(tree:LayoutNode){setCustomLayout(tree);void api.invoke('paneLayout',{tree,workspace:{visible:workspace,view:workspaceView,owner:workspaceOwner||chatId}}).catch(error=>setError(errorText(error)));}
  function revealPane(id:string){if(!customLayout)return;const group=findGroupOfPane(customLayout,id);if(group&&group.active!==id)arrange(setActivePane(customLayout,group.id,id));}
  useEffect(()=>{if(layoutReady&&customLayout&&paneLayout!==customLayout)arrange(paneLayout);},[layoutReady,customLayout,splitId,dockedHere.join('|'),detachedViews.join('|'),extraChats.join('|')]);
  useEffect(()=>{if(layoutReady&&customLayout)void api.invoke('paneLayout',{tree:paneLayout,workspace:{visible:workspace,view:workspaceView,owner:workspaceOwner||chatId}}).catch(error=>setError(errorText(error)));},[workspace,workspaceView,workspaceOwner]);
  function paneTitle(id:string){const pane=paneKind(id);return pane?.kind==='main'?'Main chat':pane?.kind==='workspace'?'Workspace':pane?.kind==='workspaceView'?workspaceTitle(pane.view):pane?.kind==='chat'?'Chat · '+(state.chats.find(c=>c.id===pane.id)?.title||'Chat'):pane?.kind==='agent'?'Agent · '+(state.turns.find(turn=>turn.id===pane.id)?.automatic?.description||'Agent'):pane?.kind==='job'?'Model · '+modelLabel(state.turns.filter(t=>t.chatId===pane.id).at(-1)?.model||''):id;}
  async function popPane(id:string){try{const pane=paneKind(id);if(pane?.kind==='main'&&chatId)await call('openChatWindow',{chatId});else if(pane?.kind==='chat')await call('openChatWindow',{chatId:pane.id});else if(pane?.kind==='job'){const turn=state.turns.filter(t=>t.chatId===pane.id).at(-1);if(turn){await api.invoke('openJob',{id:turn.id});undockJob(pane.id);}}}catch(error){setError(errorText(error));}}
  function detachView(view:WorkspaceView,detached:boolean){
    const next=detached?[...new Set([...detachedViews,view])]:detachedViews.filter(item=>item!==view);setDetachedViews(next);
    if(detached){const other=detachedViews[0],anchor=findGroupOfPane(paneLayout,other?'workspace:'+other:'main');if(anchor)arrange(insertAtGroup(paneLayout,anchor.id,'workspace:'+view,other?'center':'right')||paneLayout);}
    else{setWorkspace(true);setWorkspaceView(view);setWorkspaceSections(false);arrange(reconcileTree(paneLayout,windowTree(splitId,splitDirection,splitSize,dockedHere,next,extraChats)));}
  }
  const share=useShare(state,call,chatId),worktree=useWorktree(call,choose);
  // The chat's controls inside the message box (chat-chrome.tsx).
  const dock=chatDock({state,chat,chatId,turns:chatTurns,call,usageId,details,setDetails,refreshUsage,openConnections:()=>setSettings('connections'),elsewhere:otherEditor});
  return <div className="app-frame"><header className="app-titlebar" aria-label="Window title bar"><button className="app-menu-trigger" aria-label="Ghidorah menu" aria-haspopup="menu" title="Ghidorah · Restart or quit" onClick={()=>void call('appMenu')}><img className="app-mark" src={appIcon} alt="" aria-hidden="true" draggable={false}/><strong>Ghidorah</strong>{state.updates?.dev&&<span className="dev-tag">DEV</span>}<span className="app-menu-chevron" aria-hidden="true">⌄</span></button><UpdateChip state={state} call={call}/></header><div className={'shell '+(workspace?'workspace-open':'')}>{state.wizard?.show&&<Wizard state={state} call={call} appError={error} suppliers={<Connections state={state} call={call} setup/>} jev={<Connections state={state} call={call} setup only="typesafe"/>} openSettings={target=>{const [page,supplier]=target.split(':');if(supplier)setOpenSupplier(supplier);setSettings(page as any);}}/>}{share.element}{worktree.element}{/* Close hides it here at once, then tells the app (Koan 2026-11-16: Close did nothing while the app's answer was lost). */}{state.updates?.show&&!updateClosed&&<UpdateWindow state={state} close={()=>{setUpdateClosed(true);void call('updateClose').catch(()=>setUpdateClosed(false));}}/>}
    <SidebarPanel worktree={()=>void worktree.start()} worktreeKept={worktree.kept} appFilter={appId} selectApp={(id,rename)=>{setAppId(id);setAppPage(!!id);setAppRename(value=>rename?value+1:0);setSettings(false);if(id)setAppOpened(value=>value+1);}} glow={appPage&&appId?(chat=>chat&&{chatId:chat.id,key:appOpened})(latestChat(state.savedApps?.find(a=>a.id===appId)?.chatIds||[],state.chats,state.turns)):null} state={state} selected={chatId} choose={choose} call={call} create={addProject} split={openSplit} pane={id=>void openPane(id)} terminal={id=>void openWorkspace('terminal',id)} settings={page=>{setSettings(page||false);if(!page){setAppPage(false);setAppId(null);}}}/>

    <PaneShell layout={paneLayout} change={arrange} arranged={!!customLayout} title={paneTitle} popOut={id=>void popPane(id)} hidden={[...(workspace?[]:['workspace']),...(state.workspaceWindows||[]).map(view=>'workspace:'+view)]} chatSplit={{size:splitSize,direction:splitDirection,setSize:setSplitSize}} panes={{
      main:<ChatViewContext.Provider value={viewMode}><section data-view-mode={viewMode} className="primary-chat-pane" aria-label="Main chat" onFocusCapture={()=>setFocusedChat(chatId)}>
    {appPage&&state.savedApps?.some(a=>a.id===appId)?<AppOverview app={state.savedApps.find(a=>a.id===appId)!} state={state} key={appId} renameRequest={appRename} choose={choose} notice={setError} call={api.invoke}/>:<main onDragOver={event=>{if(event.dataTransfer.types.includes('Files')){event.preventDefault();event.dataTransfer.dropEffect=busy?'none':'copy';}}} onDrop={event=>{if(event.dataTransfer.files.length){event.preventDefault();void attach(Array.from(event.dataTransfer.files));}}}>
      <PaneHeader className="titlebar"><ChatTitleMark state={state} chatId={chatId} none={<span className="code-icon">⌘</span>}/><span className="chat-title">{chat?.title||'New chat'}</span><ChatActions chatId={chatId||undefined} shortcuts handoff={chatId?()=>void startHandoff(call,chatId).catch(()=>{}):undefined} artwork={artworkAction(state,chat,draft,otherEditor||!!chat?.archived,text=>{writeDraft(text);drafts.flush();composer.current?.focus();})}/><VoiceLineMark apps={state.savedApps} call={call}/><BackendStatus state={state} connection={connectionStatus}/><WorkspaceSwitch open={workspace&&(workspaceOwner||chatId)===chatId} news={workspaceNote} toggle={()=>toggleWorkspace()}/></PaneHeader>
      <ArchivedNotice chat={chat} call={call}/>
      <SideChatNotice state={state} chat={chat} call={call}/><HandoverNotice state={state} chat={chat} call={call}/>
      <GoalPanel key={chatId} chatId={chatId} goal={state.goals?.find(goal=>goal.id===chatId)} busy={working} call={call}/>
      <AgentPills key={'agents:'+chatId} state={state} chatId={chatId} call={call} openAgent={id=>openAgent(id,chatId)} folded={panelChat===chatId}/>
      <div className="transcript" ref={scroller} onScroll={follow.onScroll}>
        {!turns.length?<div className="empty"><WelcomeArt font={artFont}/>{!project?<button className="primary" onClick={()=>void addProject()}>New chat</button>:!connected?<button className="primary" onClick={()=>void call('wizardOpen',{step:'suppliers'})}>Connect a supplier</button>:null}</div>:<div className="messages">{turns.filter(t=>!isJoinedTurn(t,turns)).map(t=><article className="turn" key={t.id} data-turn-id={t.id} tabIndex={-1} data-status={t.status} onContextMenu={share.open(t)}>
          <PromptRow t={t} turns={turns} call={call}/>
          {!waitsItsTurn(t)&&<TurnRow state={state} t={t} call={rowCall} pool={pool} chatId={chatId} addModel={()=>setSettings('chat-models')} index={index}/>}<SideAnswerRows state={state} turnId={t.id}/>{!waitsItsTurn(t)&&share.actions(t)}
        </article>)}</div>}
      </div>
      <ChatBottom className="bottom-area" state={state} chat={chat} chatId={chatId} turns={turns} scroller={scroller} call={call} error={error} dismiss={()=>setError('')} draft={draft} connections={()=>setSettings('connections')}
        before={<WorkReview state={state} call={call}/>}
        notes={<>{inSplit&&<div className="hint"><span>This chat is open in another pane.</span><button onClick={()=>void (extraChats.includes(chatId)?closePane(chatId):closeSplit())}>Continue here</button></div>}
        {popped&&<div className="hint"><span>This chat is open in another window.</span><button onClick={()=>void call('openMainChat',{chatId})}>Continue here</button></div>}{dock.note}</>}
        boxKey={chatId} box={{voice:()=>void call('voiceOpen',{chatId}),dictationChat:otherEditor?'':chatId||'',attaching,attach:files=>void attach(files),remove:id=>void call('attachmentRemove',{chatId,id}),inputRef:composer,disabled:!layoutReady||!chat||otherEditor,busy,working,change:text=>writeDraft(text),submit:()=>void submit(),other:{label:sendNowOn?'Wait its turn':'Send now',run:()=>void submit(undefined,false)},stop:()=>void call('stop',{chatId}),plugins:()=>setSettings('plugins'),left:dock.left,right:dock.right,sideChat:chat&&!chat.sideSourceId?()=>void openSideChat():undefined,addModel:chat?()=>setSettings('chat-models'):undefined}}
        correction={!otherEditor&&working&&(!!draft.trim()||!!chat?.attachments?.length)} sendNowOn={sendNowOn} under={dock.under}/>
    </main>}
    </section></ChatViewContext.Provider>,
      ...(splitId?{['chat:'+splitId]:<section className="secondary-chat-pane" aria-label="Split chat" onFocusCapture={()=>setFocusedChat(splitId)}><div className="split-controls">{!customLayout&&<><button aria-label="Split chats side by side" aria-pressed={splitDirection==='row'} onClick={()=>setSplitDirection('row')}>Side by side</button><button aria-label="Stack split chats" aria-pressed={splitDirection==='column'} onClick={()=>setSplitDirection('column')}>Stacked</button></>}<button aria-label="Pop out split chat" onClick={()=>void call('openChatWindow',{chatId:splitId}).then(()=>setSplitId(''))}>New window</button></div><SideJob key={splitId} chatId={splitId} ordinary embedded={{close:()=>void closeSplit(),select:()=>{const id=splitId;setSplitId('');choose(id);},workspace:view=>void openWorkspace(view,splitId),agent:id=>openAgent(id,splitId),plugins:()=>setSettings('plugins'),sideChat:()=>void openSideChat(splitId),panelOpen:panelChat===splitId,togglePanel:()=>toggleWorkspace(splitId)}}/></section>}:{}),
      ...Object.fromEntries(extraChats.map(id=>['chat:'+id,<section className="secondary-chat-pane" aria-label={'Chat pane: '+(state.chats.find(chat=>chat.id===id)?.title||'Chat')} onFocusCapture={()=>setFocusedChat(id)}><SideJob key={id} chatId={id} ordinary embedded={{close:()=>void closePane(id),select:()=>{void closePane(id).then(()=>choose(id));},workspace:view=>void openWorkspace(view,id),agent:agent=>openAgent(agent,id),plugins:()=>setSettings('plugins'),sideChat:()=>void openSideChat(id),panelOpen:panelChat===id,togglePanel:()=>toggleWorkspace(id)}}/></section>])),
      ...Object.fromEntries(dockedHere.map(id=>['job:'+id,<div className="job-dock-pane" key={id}><SideJob chatId={id} embedded={{close:()=>undockJob(id),select:()=>{},workspace:view=>void openWorkspace(view),plugins:()=>setSettings('plugins'),sideChat:()=>{}}}/></div>])),
      ...Object.fromEntries(detachedViews.map(view=>['workspace:'+view,null])),
      workspace:<WorkspacePanel state={state} agentRequest={agentRequest} requests={turn=><TurnRequests state={state} t={turn} call={call}/>} sections={workspaceSections} setSections={setWorkspaceSections} openSettings={()=>setSettings('subscriptions')} onCommentDirty={dirty=>{workspaceComment.current={dirty,owner:workspaceOwner||chatId};}} activity={chatActivity(state,workspaceOwner||chatId)} popped={state.workspaceWindows||[]} detached={detachedViews} detach={detachView} fileRequest={fileRequest} theme={theme} chatId={workspaceOwner||chatId} root={state.defaultFolder||null} visible={workspace} view={workspaceView} setView={setWorkspaceView} onHide={()=>setWorkspace(false)} call={(method,args)=>api.invoke(method,args)} terminalRequest={terminalRequest}/>,
    }}/>

    {settings&&<SettingsDialog page={settings} select={setSettings} close={()=>setSettings(false)} marks={hermesWaiting(state)?{updates:hermesWaitingNote}:{}}>{(settings==='models'||settings==='chat-models')?<ModelPool defaults={settings==='models'} state={state} chatId={chatId} call={call} connections={()=>setSettings('connections')}/>:settings==='connections'?<Connections state={state} call={call} open={openSupplier}/>:settings==='mcp'?<McpSettings state={state} call={call}/>:settings==='sharing'?<ShareSettings state={state} call={call}/>:settings==='security'?<SecuritySettings state={state} call={call} openSupplier={id=>{setOpenSupplier(id);setSettings('connections');}}/>:settings==='memory'?<MemorySettings state={state} call={call}/>:settings==='always-on'?<AlwaysOnSettings state={state} call={call}/>:settings==='remote'?<RemoteSettings state={state} call={call}/>:settings==='routines'?<RoutinesSettings state={state} call={call}/>:settings==='images'?<ImageSettings call={call} connections={()=>setSettings('connections')}/>:settings==='voice'?<VoiceSettings state={state} call={call}/>:settings==='subscriptions'?<SubscriptionsSettings state={state} call={call} openConnections={()=>setSettings('connections')}/>:settings==='updates'?<UpdatesSettings state={state} call={call} whatsNew={()=>{setSettings(false);setUpdateClosed(false);void call('updateOpen');}}/>:settings==='publishing'?<PublishingSettings state={state} call={call}/>:settings==='browser'?<BrowserSettings state={state} call={call}/>:(settings==='plugins'||settings==='skills')?<PluginsSettings key={settings} changes={state.pluginChanges} call={(method,args)=>api.invoke(method,args)} skills={settings==='skills'}/>:<div className="general-settings"><SettingsCard title="Root working folder"><p>All chats work here. Models create files and subfolders when the task needs them.</p><div className="folder-setting"><span>{state.defaultFolder||'No folder selected'}</span><div className="actions"><button onClick={()=>void call('workingFolder',{})}>Choose folder</button>{state.defaultFolder&&<button onClick={()=>void call('workingFolder',{clear:true})}>Clear</button>}</div></div></SettingsCard><SettingsCard title="New chats"><label>Default permission mode<select aria-label="Default permission mode" value={state.defaultMode||'manual'} onChange={event=>void call('defaultPermissionMode',{mode:event.target.value}).catch(()=>{})}>{Object.entries(modes).map(([mode,label])=><option key={mode} value={mode}>{label}</option>)}</select></label><label>A message sent while a reply runs<select aria-label="A message sent while a reply runs" value={state.sendNowDefault?'now':'wait'} onChange={event=>void call('sendNowDefault',{enabled:event.target.value==='now'}).catch(()=>{})}><option value="wait">Waits its turn</option><option value="now">Stops the reply and sends now</option></select></label><p>Applied to new chats. Each chat keeps its own permission mode and its own Send now switch in the chat bar.</p></SettingsCard><SettingsCard title="Behavior"><label>Clicking an app<select aria-label="Clicking an app" value={state.appClick||'chat'} onChange={event=>void call('appClick',{opens:event.target.value}).catch(()=>{})}><option value="chat">Opens its last chat · double-click opens its page</option><option value="page">Opens its page</option></select></label></SettingsCard><SettingsCard title="Appearance"><div className="settings-form-grid"><label>Theme<select aria-label="Theme" value={theme} onChange={e=>setTheme(e.target.value)}><option value="dark">Dark</option><option value="light">Light</option><option value="black">Black</option><option value="contrast">High contrast</option><option value="paper">Warm paper</option><option value="terminal">Terminal</option><option value="darkroom">Darkroom</option><option value="amber">Amber</option><option value="neuromancer">Neuromancer</option><option value="outrun">Outrun</option><option value="tannhauser">Tannhäuser</option><option value="arctic">Arctic</option><option value="vampire">Vampire</option><option value="ember">Ember</option></select></label><div className="settings-look-switches"><Switch checked={edges} label="Gradient outlines" title="Edges of panels, menus and the message box fade between two of the theme's colours" onChange={setEdges}/><Switch checked={wash} label="Gradient background" title="A soft glow of the theme's colours across the window" onChange={setWash}/></div><label>Text size<select aria-label="Text size" value={textSize} onChange={e=>setTextSize(Number(e.target.value))}>{textSizes.map(size=><option key={size} value={size}>{Math.round(size*100)}%</option>)}</select></label><label>Font<select aria-label="Font" value={font} onChange={e=>setFont(e.target.value)}>{fontChoices(installedFonts,font).map(name=><option key={name} value={name} style={{fontFamily:JSON.stringify(name)}}>{name}</option>)}</select></label><label>Opening artwork font<select aria-label="Opening artwork font" value={artFont} onChange={event=>{setArtFont(event.target.value);localStorage.setItem('welcome-font',event.target.value);}}>{artFontNames.map(font=><option key={font}>{font}</option>)}</select></label></div></SettingsCard><ProjectSettings key={chatId} chatId={chatId} call={call}/><SettingsCard title="Setup"><div className="settings-action-row"><span>Setup</span><button onClick={()=>{setSettings(false);void call('wizardOpen').catch(()=>{});}}>Open setup</button></div></SettingsCard></div>}{error&&<p className="error" role="alert">{error}</p>}</SettingsDialog>}
  </div></div>;
}
const sideChat=new URLSearchParams(location.hash.slice(1)).get('job');
const chatWindow=new URLSearchParams(location.hash.slice(1)).get('chat');
const agentWindow=new URLSearchParams(location.hash.slice(1)).get('agent');
const workspaceWindow=new URLSearchParams(location.hash.slice(1)).get('workspace');
const appWindow=new URLSearchParams(location.hash.slice(1)).get('app');
appearance();
window.addEventListener('storage',event=>{if(event.key==='text-size'||event.key==='ui-font')appearance();});
createRoot(document.getElementById('root')!).render(location.hash==='#wake'?<WakeWindow/>:location.hash==='#voice'?<VoiceWindow/>:location.hash==='#voices'?<VoicesWindow/>:location.hash==='#room'?<RoomWindow/>:agentWindow?<AgentWindow id={agentWindow}/>:workspaceWindow?<WorkspaceWindow/>:appWindow?<AppWindow appId={appWindow} chat={(id,terminal)=><SideJob key={id} chatId={id} ordinary inApp={{terminal}}/>}/>:sideChat?<SideJob chatId={sideChat}/>:chatWindow?<SideJob chatId={chatWindow} ordinary/>:<App/>);
