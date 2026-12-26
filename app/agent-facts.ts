// What the app holds about one agent, worked out once for every place that shows it: the agent's view (in the
// Workspace panel and in its own window), its card and its lane on the time line (Koan's pick 2026-12-25: version 3,
// the Deck). Everything here is read from the agent's turn, its tool calls and its waiting permission; nothing is kept.
import {planSteps,type TaskItem} from './activity';
import {activityInfo,base,object} from './tool-words';
import type {Approval,ToolCall,Turn} from './types';

export type AgentState='running'|'ask'|'done'|'stopped'|'failed';
/** Where an agent stands: at work, waiting for the user, done, stopped by hand, or ended by a fault. */
export function agentState(turn:Pick<Turn,'status'>,asking=false):AgentState{
 if(turn.status==='running'||turn.status==='waiting'||turn.status==='stopping')return asking?'ask':'running';
 return turn.status==='completed'?'done':turn.status==='stopped'?'stopped':'failed';
}
export const stateWords:Record<AgentState,string>={running:'Working',ask:'Waiting for you',done:'Done',stopped:'Stopped',failed:'Failed'};
/** A permission the user can answer with Allow once or Deny where it is named: a tool call, with nothing else to read
 * first. A question, a plan to review, project settings and screen control are answered in the agent's own view. */
export function plainPermission(approval:Pick<Approval,'method'|'params'|'waiting'>){
 return !approval.method.startsWith('clarify')&&approval.method!=='project-trust'&&!approval.params?.plan&&!approval.params?.screenApp&&!approval.waiting;
}
/** The tool call a permission asks for, as a tool row the action list can describe. */
export function askedTool(approval:Pick<Approval,'params'>):ToolCall{
 const [name,...rest]=String(approval.params?.description||'').split('\n');let args:any={};
 try{args=JSON.parse(rest.join('\n'));}catch{}
 return {id:'',turnId:'',name:name||'Tool',args,result:null,status:'pending'};
}
/** The agent's brief: the prompt of the Agent call that started it. An agent started before the app kept that call's
 * id is matched by its description, when one call of the starting reply has it. */
export function agentBrief(turn:Pick<Turn,'automatic'>,tools:ToolCall[]):string{
 const automatic=turn.automatic;if(!automatic)return '';
 const prompt=(tool?:ToolCall)=>{const value=object(tool?.args)?.prompt;return typeof value==='string'?value.trim():'';};
 if(automatic.toolId)return prompt(tools.find(tool=>tool.id===automatic.originTurnId+':'+automatic.toolId));
 const same=tools.filter(tool=>tool.turnId===automatic.originTurnId&&/^(agent|task)$/i.test(tool.name||'')&&object(tool.args)?.description===automatic.description);
 return same.length===1?prompt(same[0]):'';
}
export interface AgentFacts {
 /** Its tool calls in order, without the app's own bookkeeping. */steps:ToolCall[];
 /** The files it wrote or edited, in the order it first touched them. */files:string[];
 /** Its own task list, dropped steps left out. */list:TaskItem[];done:number;
 /** Tokens it used, once Claude reports them. */tokens:number|null;
}
/** `own`: the agent's tool calls. */
export function agentFacts(turn:Pick<Turn,'usage'>,own:ToolCall[]):AgentFacts{
 const steps=own.filter(tool=>!activityInfo(tool).internal),list=(planSteps(own)||[]).filter(item=>item.status!=='cancelled');
 const files=[...new Set(steps.flatMap(tool=>{const info=activityInfo(tool);return info.kind==='edit'&&info.state==='completed'?info.files:[];}))];
 const tokens=(turn.usage as any)?.native_task_usage?.total_tokens;
 return {steps,files,list,done:list.filter(item=>item.status==='completed').length,tokens:typeof tokens==='number'&&Number.isFinite(tokens)?tokens:null};
}
/** A file's short name for a chip. */
export const fileName=base;
/** Time on a clock: 0:42, 4:12, 1:05:09. */
export function clock(ms:number){
 const seconds=Math.max(0,Math.floor(ms/1000)),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),two=(value:number)=>String(value).padStart(2,'0');
 return hours?hours+':'+two(minutes)+':'+two(seconds%60):minutes+':'+two(seconds%60);
}
/** Every tool call of the given turns, by turn. */
export function toolsByTurn(tools:ToolCall[],ids:Iterable<string>){
 const by=new Map<string,ToolCall[]>([...ids].map(id=>[id,[]]));
 if(by.size)for(const tool of tools)by.get(tool.turnId)?.push(tool);
 return by;
}
export interface AgentLane {id:string;name:string;state:AgentState;
 /** Shares of the shared time line, 0 to 100: where it started, how long it ran, and where it began to wait. */
 from:number;width:number;wait?:{from:number;width:number};
 /** Where each of its steps started. */marks:number[];}
/** The agents on one time line, oldest first: from the first start to now, or to the last end when all have ended. */
export function agentLanes(agents:Turn[],tools:Map<string,ToolCall[]>,asking:Set<string>,now:number):{lanes:AgentLane[];span:number}{
 if(!agents.length)return {lanes:[],span:0};
 const rows=[...agents].sort((a,b)=>a.created-b.created),start=rows[0].created;
 const ends=rows.map(turn=>['running','waiting','stopping'].includes(turn.status)?now:turn.finished||turn.lastActivity||turn.created);
 const span=Math.max(1000,...ends.map(end=>end-start)),share=(value:number)=>Math.max(0,Math.min(100,(value-start)/span*100));
 return {span,lanes:rows.map((turn,index)=>{
  const state=agentState(turn,asking.has(turn.id)),end=Math.max(ends[index],turn.created),waited=state==='ask'?Math.min(end,Math.max(turn.created,turn.stageSince||end)):end;
  return {id:turn.id,name:turn.automatic?.description||turn.automatic?.agentType||'Agent',state,from:share(turn.created),width:share(waited)-share(turn.created),
   ...(state==='ask'?{wait:{from:share(waited),width:share(end)-share(waited)}}:{}),
   marks:(tools.get(turn.id)||[]).filter(tool=>tool.started!=null&&!activityInfo(tool).internal).map(tool=>share(tool.started!))};
 })};
}
