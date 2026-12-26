// A tool step in plain words (TRIS-TODO 4.1, Koan's pick A2 on 2026-10-10), out of tool-activity.tsx so main can say
// it too (Koan 2026-12-19: the Room's Thinking pill shows the step a working chat is on, in its chat's words). No
// React here.
import type {ToolCall} from './types';
import {toolResultFailed} from './tool-result';

export const object=(value:any):any=>{try{if(typeof value==='string')return JSON.parse(value);}catch{}return value;};
// Tris checking or describing its own tools: bookkeeping, not work (Koan: "internal steps hidden").
// Task lists show as the reply's plan checklist (plan-checklist.tsx), so they are not counted as actions either.
const internal=new Set(['inspect_action','tool_describe','toolsearch','tool_search','connected_tools','goal_status','todowrite','todo','todo_list','taskcreate','taskupdate','tasklist','taskget']);
export const base=(file:string)=>file.split(/[/\\]/).filter(Boolean).at(-1)||file;
const clip=(text:string,size:number)=>{const one=text.replace(/\s+/g,' ').trim();return one.length>size?one.slice(0,size-1)+'…':one;};
const host=(url:string)=>{try{return new URL(url).host;}catch{return clip(url,50);}};

// One description per tool record (long chats, 2026-12-25): a window keeps a record's object until the record changes
// (row-memo.ts), and every pass over a chat's messages asks for each of its tools again. Worked out afresh each time,
// a pass over a chat of 3,600 tools took 140 ms and one of 10,800 tools 350 ms. Callers read the description only.
const described=new WeakMap<ToolCall,ReturnType<typeof describe>>();
export function activityInfo(tool:ToolCall){let info=described.get(tool);if(!info){info=describe(tool);described.set(tool,info);}return info;}
function describe(tool:ToolCall){
 const args=object(tool.args)||{},raw=object(tool.result),result=raw?.content?.length===1&&raw.content[0].type==='text'?object(raw.content[0].text):raw;
 const key=(tool.name||'Tool').split('__').at(-1)!.toLowerCase();
 const kind=/^(bash|terminal|exec_command|shell|run_command)$/.test(key)?'command':/^(read|read_file|readfile|read_text_file)$/.test(key)?'read':/^(write|write_file|edit|edit_file|apply_patch|patch|multiedit|multi_edit)$/.test(key)?'edit':/web|browse|fetch/.test(key)?'web':/search|grep|glob/.test(key)?'search':'tool';
 const failed=tool.status==='failed'||tool.status==='error'||toolResultFailed(tool.result);
 const state=['stopped','uncertain'].includes(tool.status)?tool.status:failed?'failed':tool.status;
 const returnedPaths=[...(Array.isArray(result?.files_modified)?result.files_modified:[]),...(Array.isArray(result?.files_created)?result.files_created:[]),...(Array.isArray(result?.files_deleted)?result.files_deleted:[])];
 const paths=returnedPaths.length?returnedPaths:[args.file_path,args.path,args.filename,args.notebook_path];
 const files=['read','edit'].includes(kind)?[...new Set(paths.filter((p):p is string=>typeof p==='string'&&!!p))]:[];
 // Counts come from the returned diff, never from an edit that was merely requested.
 let counts:{added:number;removed:number}|null=null;
 if(kind==='edit'&&state==='completed'&&typeof result?.diff==='string'&&result.diff){
  let old=0,next=0;counts={added:0,removed:0};
  for(const line of result.diff.split(/\r?\n/)){
   const header=line.match(/^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/);
   if(header){old=Number(header[1]??1);next=Number(header[2]??1);}
   else if(line.startsWith('+')&&next>0){counts.added++;next--;}
   else if(line.startsWith('-')&&old>0){counts.removed++;old--;}
   else if(line.startsWith(' ')&&old>0&&next>0){old--;next--;}
  }
 }
 const detail=[args.description,args.command,args.query,args.pattern,args.url].find(v=>typeof v==='string')||'';
 // Plain words: Claude's own command description when there is one; otherwise Tris writes a short phrase.
 const file=files[0]?base(files[0])+(files.length>1?' and '+(files.length-1)+' more':''):'';
 const pattern=String(args.pattern??args.query??args.regex??'');
 const words=typeof args.description==='string'&&args.description.trim()?clip(args.description,90)
  :kind==='command'?(String(args.command??args.cmd??'').trim()?'Run '+clip(String(args.command??args.cmd),70):'Run a command')
  :kind==='read'?'Read '+(file||'a file')
  :kind==='edit'?(/^write/.test(key)?'Write ':'Edit ')+(file||'a file')
  :kind==='search'?(key==='glob'?'Find files '+clip(pattern,50):pattern?'Search for "'+clip(pattern,50)+'"':'Search files')
  :key==='preview_page'?(args.action==='publish'?'Publish the page "'+clip(String(args.title??''),50)+'"':args.action==='delete'?'Delete a page':args.action==='read'?'Read a page':args.action==='list'?'List your pages':'Read the page guide')
  :kind==='web'?(/search/.test(key)?'Search the web for "'+clip(pattern,50)+'"':'Open '+host(String(args.url??'')))
  :clip(key.replace(/_/g,' ').replace(/^\w/,c=>c.toUpperCase())+(detail?' '+detail:''),80);
 return {kind,key,args,result,files,detail,counts,state,words,internal:internal.has(key)};
}
