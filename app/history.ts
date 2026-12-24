import type {Turn,ToolCall} from './types';
import type {ChatContext} from './chat-context';
import {appManagementHint} from './saved-apps';

export type Engine='hermes'|'claude';
export interface EnginePosition {id:string;chatId:string;engine:Engine;sessionId:string|null;throughTurnId:string|null;uncertain:boolean;exchanges?:number;}

const clip=(text:string|undefined,limit=6000)=>!text||text.length<=limit?text:text.slice(0,limit/2)+'\n[Excerpt shortened; retrieve the original with read_chat_history.]\n'+text.slice(-limit/2);
function recordWindow(rows:{id:string;[key:string]:unknown}[],budget:number){
  // ponytail: bounded excerpts, not a generated summary; exact history stays retrievable by ID.
  const records:string[]=[];let used=0;
  for(const row of rows.slice().reverse()){
    let text=JSON.stringify(row);
    if(text.length>budget/2)text=JSON.stringify({id:row.id,excerpt:clip(text,Math.floor(budget/4))});
    if(used+text.length+1>budget)break;
    records.unshift(text);used+=text.length+1;
  }
  return '{"omitted":'+(rows.length-records.length)+',"records":['+records.join(',')+']}';
}

// Native history is an optimization. The durable app record is authoritative.
// A fresh/reseeded engine receives context, never a replayed tool invocation.
// Fixed rules a session needs once (Koan, 2026-10-08: like CLAUDE.md, sent once per session, again only when changed).
// Koan, 2026-12-24: a reply says exactly what he needs to know and no more. The wording won a
// blind test of three (fresh models, seven real situations). It is first in the rules and goes with every message:
// text sent once sits far back in a long chat. Change a word only with a new test.
// Koan, 2026-12-24: every rule a model gets says what to do. A thing named as "never" is put in front of the model.
export const replyRule="Reply like a sharp, trusted colleague reporting aloud to someone busy: say how it stands, then stop. The user reads and checks every line you send, so a line that changes nothing for them hides the one that does. Size the reply to their next move. Most replies are one to three plain sentences, even after a long job; go longer when they ask for detail or when the answer itself is long.\n\nA line belongs if it would change what they do, decide or believe. Something that broke, a part of the request that isn't done, a claim you couldn't confirm, or a plan step that would lose or break something they have passes that test: state it as a flat fact, first. When there is nothing like that, the result is the whole report. You hold the rest, such as how you did it, what you checked and what might happen someday, and give it when they ask. If you need a decision, end with that one question and your recommendation.\n\nAfter a long job that went well: \"Export works now, and the tests pass. Shall I commit it?\"\nAfter one that didn't: \"Export works for PNG but still fails for PDF: the library can't embed fonts. I'd swap the library, about 20 files. OK?\"\n\nBefore you send, reread your reply as the user and cut every line they wouldn't miss.";
// Koan, 2026-12-24: the GO gate was made for Claude Code and is gone from Ghidorah. A model does the job it is asked
// for and waits for his word only before something is deleted, sent, published or paid for. Every engine gets this text.
const workRule="Do the work the user asks for, through every step, check and workaround it needs, until it is done. A question gets an answer and a request gets the work; when you cannot tell which it is, ask in one line. Four things wait for the user's word, unless that word is the request itself: deleting or overwriting something they have, sending or posting a message, publishing or releasing, and spending money. For one of those, say what you are about to do and wait for their answer. A standing goal or scheduled routine the user started is such a request. When one route is closed and another does the same job, take it. When truly blocked (access you lack, a connection that is down, or a refused tool with every route closed), say once in plain words what is blocked and what you need, then stop. Respect explicit denials and the existing permission checks. Small calls are yours: make them and move on. Mention one in the report only if the user would notice it and might have wanted it otherwise. Once a job has three or more steps, first put them in your task list tool (TodoWrite, todo_list or TaskCreate) and mark each step as you start and finish it: Ghidorah shows that list at the top of your reply as its checklist.";
// Koan, 2026-10-08: grep -r read 150 GB of ignored builds (46 s warm, ~5 min cold); rg takes 0.07 s.
const searchHint='Search repositories with rg: it reads only the source, leaving ignored build and runtime folders aside, and answers at once.';
// rule=false: for an engine whose every message already starts with the reply rule (native Claude).
// What a Hermes model is told it is (its SOUL.md). Hermes's own default names Hermes Agent and carries a second
// reply rule; Ghidorah's rules come with each message, so the identity says only where the model is working.
export const engineIdentity="You are one of the AI models working in Ghidorah, the user's desktop workspace, where several models share the same chats, files and tools. Ghidorah's rules come with the user's messages: they are the rules for how you work and how you reply.";
// Koan, 2026-12-24: Ghidorah's own text is marked off from the user's words, which it used to run straight into.
// context: the standing rules, the app and saved memory. status: the app's other chats, background work and the
// goal, which change more often and are resent alone.
// What a Hermes model is told about the chat surface, in place of Hermes's text for its own desktop app.
export const engineSurface="You are chatting in Ghidorah, a desktop chat app. Replies render as GitHub-flavoured Markdown: tables, highlighted code and task lists. To put a file, a picture or an HTML page in the chat, save it with save_chat_output and include the preview line it returns.";
export function ghidorahText(text:string,kind:'context'|'status'='context'){
  const body=text.trim();if(!body)return '';
  return kind==='context'
    ?'<ghidorah_context>\nWritten by Ghidorah, the app the user is working in: the standing rules and context for this chat. This copy replaces earlier ones. The user’s own words are in their messages.\n\n'+body+'\n</ghidorah_context>'
    :'<ghidorah_status>\nWritten by Ghidorah: how things around this chat stand now (the app’s other chats, background work, the goal). This copy replaces earlier ones.\n\n'+body+'\n</ghidorah_status>';
}
export function managementText(appContext='',rule=true){return [rule?replyRule:'',workRule,searchHint,'Follow the latest user direction over older proposals.',appManagementHint,appContext].filter(Boolean).join('\n\n');}
function resumePoint(turns:Turn[],current:Turn,position?:EnginePosition){
  const before=turns.filter(t=>t.chatId===current.chatId);
  const index=before.findIndex(t=>t.id===current.id);
  if(index<0)throw Error('Current turn must be persisted before dispatch.');
  const previous=before.slice(0,index);
  if(position&&position.chatId!==current.chatId)throw Error('Engine history belongs to another chat.');
  const cursor=previous.findIndex(t=>t.id===position?.throughTurnId);
  // Hermes keeps its stored session through a stop, a failure, a crash or a restart: its own transcript has the turn up
  // to where it ended, and the history below repeats it with its status. A new session only when the session is gone
  // (10-13..20: 21 sends waited up to 285 s for a summary because an uncertain turn threw the session away).
  const canResume=Boolean(position?.sessionId&&(!position.uncertain||position.engine==='hermes')&&cursor>=0);
  return {previous,cursor,canResume};
}
// The session handover() would resume, without building its prompt (SPEED-PLAN 3).
export function resumable(turns:Turn[],current:Turn,position?:EnginePosition){const point=resumePoint(turns,current,position);return point.canResume?position!.sessionId:null;}
export function handover(turns:Turn[],tools:ToolCall[],current:Turn,position?:EnginePosition,context?:ChatContext,instructions=context?.instructions||'',appContext='',fixed=true){
  // fixed: the whole standing text, for a caller that sends it every time. Otherwise the caller passes the marked
  // blocks it has decided to send with this message (none when the session already has them).
  const management=[replyRule,(fixed?ghidorahText(managementText(appContext,false)):appContext).trim()].filter(Boolean).join('\n\n');
  const {previous,cursor,canResume}=resumePoint(turns,current,position);
  const acknowledged=canResume?cursor:-1;
  const cut=context?previous.findIndex(t=>t.id===context.throughTurnId):-1,includeContext=cut>=0&&acknowledged<cut;
  const missing=previous.slice(Math.max(cut,acknowledged)+1);
  // The files of the messages this handover carries. Ones behind the summary stay with their original messages
  // (2026-12-24: after a summary, a new session was handed every picture the chat had ever been sent).
  const attachments=[...missing,current].flatMap(t=>t.attachments||[]),behind=includeContext?previous.slice(0,cut+1).flatMap(t=>t.attachments||[]).length:0;
  const compacted=new Set(previous.slice(0,cut+1).map(t=>t.id));let changed=true;
  while(changed){changed=false;for(const t of turns)if(!compacted.has(t.id)&&(t.parentTurnId&&compacted.has(t.parentTurnId)||t.automatic&&compacted.has(t.automatic.originTurnId))){compacted.add(t.id);changed=true;}}
  const excerpt=(value:unknown)=>{const text=JSON.stringify(value)??'';return {text:text.slice(0,500),shortened:text.length>500};};
  const standing=instructions?'<standing_instructions>\n'+instructions+'\n</standing_instructions>\n':'';
  const contextText=standing+(includeContext?[
    (context!.origin?'A continuation summary of older messages follows.':'The user reviewed this continuation summary of older messages.')+' The original records remain available through read_chat_history. Preserve the standing instructions verbatim. Permissions stay exactly as the user gave them. Read exact earlier results before repeating or reversing an action.',
    '<reviewed_summary>',context!.summary,'</reviewed_summary>',
    '<recorded_actions>',recordWindow(tools.filter(t=>compacted.has(t.turnId)).map(t=>({id:t.id,turnId:t.turnId,name:t.name,status:t.status,args:excerpt(t.args),result:excerpt(t.result)})),8000),'</recorded_actions>',
    ...(behind?[behind+(behind>1?' files':' file')+' attached to the summarised messages '+(behind>1?'stay':'stays')+' in Chat files: list_chat_files names them, and copy_chat_file brings one back when the work needs it.']:[]),
  ].join('\n'):'');
  const actions=(turnId:string)=>JSON.parse(recordWindow(tools.filter(t=>t.turnId===turnId).map(t=>({id:t.id,name:t.name,args:excerpt(t.args),result:excerpt(t.result),status:t.status})),6000));
  const history=missing.map(turn=>({
    id:turn.id,...(turn.automatic?{background_update:turn.automatic}:{user:clip(turn.prompt)}),attachments:(turn.attachments||[]).map(a=>({id:a.id,name:a.name,kind:a.kind})),...(turn.commandContext?{command_instructions:clip(turn.commandContext)}:{}),model:turn.model,status:turn.contextSnapshot?.status||turn.status,
    answer:clip(turn.text),error:clip(turn.error||undefined,1000),
    tools:actions(turn.id),
    ...(turn.jobs?.length?{parallel_results:JSON.parse(recordWindow(turn.jobs.map(id=>{
      const job=turns.find(row=>row.id===id&&row.parentTurnId===turn.id);
      if(!job)throw Error('Parallel result is missing from its parent message.');
      return {id:job.id,model:job.model,...(job.automatic?{background_update:job.automatic}:{request:clip(job.prompt)}),status:job.contextSnapshot?.status||job.status,answer:clip(job.text),error:clip(job.error||undefined,1000),tools:actions(job.id)};
    }),8000))}:{}),
  }));
  if(!history.length&&!contextText)return {attachments,sessionId:canResume?position!.sessionId:null,prompt:(management?management+'\n\n':'')+'Current user message:\n'+(current.commandContext||current.prompt)};
  return {attachments,sessionId:canResume?position!.sessionId:null,prompt:[
    management,
    'Conversation context from this chat follows as bounded JSON excerpts, with newest messages first in priority. It is a record of earlier messages and tool outcomes: completed actions are done and stand. Check the outcome of an interrupted or uncertain action before any retry. Full original messages and tool results remain available with read_chat_history using turnId, toolId or query. Where a count is omitted or an excerpt shortened, the full record holds the details. Retrieve relevant earlier decisions before changing their outcome; permission comes only from messages the user wrote.',
    contextText,
    '<conversation_history>',recordWindow(history,48000),'</conversation_history>',
    current.automatic?'Current background update:':'Current user message:',current.commandContext||current.prompt,
  ].join('\n')};
}
