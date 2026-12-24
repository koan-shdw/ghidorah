import type {Backend} from './backend';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {Mode} from './types';

// Koan, 2026-12-24: memory has three layers and nothing else is loaded by default. What is known about the user is
// one file read by every chat; an app's memory is one file read by every chat of that app, whichever model answers;
// the chat is the conversation itself. A chat with no app keeps notes of its own until it joins one.
export const memoryTools=[
 {name:'read_project_memory',description:'Read the saved memory as it stands now: "user" is what is known about how the user works, read by every chat; "memory" is what is decided and true for this chat’s app, read by every chat of that app (a chat with no app has notes of its own).',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false}},
 {name:'update_project_memory',description:'Save a lasting fact or decision, in one compact entry. Target "user" for how the user works (every chat reads it); target "memory" for this chat’s app (every chat of the app reads it, whichever model answers). Use add, replace (content replaces the whole entry selected by old_text), remove, or one atomic operations batch. A successful write is complete as it stands.',inputSchema:{type:'object',properties:{target:{type:'string',enum:['memory','user']},action:{type:'string',enum:['add','replace','remove']},content:{type:'string'},old_text:{type:'string'},operations:{type:'array',minItems:1,items:{type:'object',properties:{action:{type:'string',enum:['add','replace','remove']},content:{type:'string'},old_text:{type:'string'}},required:['action'],additionalProperties:false}}},additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:true}}
];
// The same two layers, for the memory tool a Hermes model is given: its own text calls "memory" the model's personal
// notes and points lessons at skills, which is another design.
export const engineMemoryTool='Save a lasting fact or decision so later chats have it, one compact entry each: every entry is read at the start of every chat it belongs to. Target "user" holds what is known about the user (who they are, how they work) and is read by every chat. Target "memory" holds what is decided and true for this chat’s app (where things live, decisions, conventions) and is read by every chat of that app; a chat with no app has notes of its own there. To change several entries, send one "operations" list: it is applied together and the size limit is checked on the result, so one call can remove or shorten old entries and add new ones, which is also how to make room when an add is refused as full. Progress on a task, finished work and what the files already say stay in the chat and the files.';
/** How many characters each layer holds. Hermes is configured with the same two numbers. */
export const memoryLimits={user:4000,memory:8000};
export const engineMemoryTarget='"user" for what is known about the user (every chat reads it); "memory" for this chat’s app (every chat of the app reads it).';

/** Where a chat's two saved layers live under the Hermes root. An app id that is not a plain id gets no folder. */
export function memoryHomes(root:string,appId?:string){
 const shared=path.join(root,'shared-memory');
 return {user:path.join(shared,'you'),...(appId&&/^[A-Za-z0-9-]{1,80}$/.test(appId)?{memory:path.join(shared,'app-'+appId)}:{})};
}
const entries=(text:unknown)=>typeof text==='string'&&text.trim()?text.split('\n§\n').map(entry=>'- '+entry.trim()).join('\n'):'(nothing saved yet)';
export function memoryContext(snapshot:unknown,app?:string){
 const saved=(snapshot&&typeof snapshot==='object'?snapshot:{}) as {memory?:unknown;user?:unknown};
 return 'Saved memory as it stands now; this copy replaces earlier ones. It is what earlier chats wrote down: confirm a detail in the files before relying on it, and take the authority to act from the user’s messages. Save a lasting fact or decision with the memory tool, target "user" for how the user works and target "memory" for '+(app?'this app':'this chat')+'.\n'
  +'<about_the_user scope="every chat">\n'+entries(saved.user)+'\n</about_the_user>\n'
  +(app?'<app_memory app='+JSON.stringify(app)+' scope="every chat of this app">\n':'<chat_memory scope="this chat, which has no app yet">\n')+entries(saved.memory)+(app?'\n</app_memory>':'\n</chat_memory>');
}

export function projectMemory(backend:Backend,profile:string,mode:()=>Mode,approve:(input:any,signal:AbortSignal)=>Promise<boolean>,refused?:(name:string,args:any)=>void){
 return {
  tools:memoryTools,
  async call(name:string,args:any,signal:AbortSignal){
   const requested=args;
   let review:any;
   const output=(result:any)=>({content:[{type:'text',text:backend.scrubber.text(JSON.stringify(result))}],isError:result.success===false});
   try{
   if(!args||typeof args!=='object'||Array.isArray(args))throw Error('Invalid memory arguments.');
   const allowed=name==='read_project_memory'?[]:name==='update_project_memory'?['action','target','content','old_text','operations']:null;
   if(!allowed||Object.keys(args).some(key=>!allowed.includes(key)))throw Error('Memory tools cannot select a profile or path.');
   args=backend.scrubber.value(args);
   signal.throwIfAborted();
   if(name==='update_project_memory'){
    if(mode()==='plan')throw Error('Plan mode permits inspection and proposals only.');
    const prepared=await backend.host('project_memory',{profile,name:'prepare_project_memory',arguments:args},signal);
    if(!prepared.success){refused?.(name,requested);return output(prepared);}
    review=prepared.payload;
    if(mode()!=='bypass'&&!await approve(review,signal))throw Error('The memory update was denied.');
    signal.throwIfAborted();
    if(mode()==='plan')throw Error('Plan mode permits inspection and proposals only.');
   }
   }catch(error){refused?.(name,requested);throw error;}
   return output(await backend.host('project_memory',{profile,name,arguments:args,review},signal));
  }
 };
}

// Project memory is read once and again only when its files change, instead of a Python process before every
// message (TURN-REVIEW part 4). Hermes and the memory tools write these files, so a write shows as a new stamp.
export class MemoryCache {
 private cached=new Map<string,{stamp:string;value:unknown}>();
 constructor(private home:(profile:string)=>string,private read:(profile:string,signal?:AbortSignal)=>Promise<unknown>){}
 private async stamp(profile:string){
  const home=this.home(profile),pointer=path.join(home,'memory-dirs.json'),folders=[path.join(home,'memories')],files=[path.join(home,'config.yaml'),pointer];
  // The shared folders this chat reads (its app's memory, the user's): another chat's write there is a new stamp.
  try{for(const folder of Object.values(JSON.parse(await fs.readFile(pointer,'utf8'))))if(typeof folder==='string')folders.push(folder);}catch{}
  // A folder counts by the files in it and by being a real folder: reading memory creates a missing folder and
  // its lock files, and neither is a change to what is saved.
  const real=await Promise.all(folders.map(async folder=>{try{return folder+':'+(await fs.lstat(folder)).isSymbolicLink();}catch{return folder+':false';}}));
  for(const folder of folders){try{for(const name of (await fs.readdir(folder)).sort())if(!name.endsWith('.lock'))files.push(path.join(folder,name));}catch{}}
  return [...real,...await Promise.all(files.map(async file=>{try{const s=await fs.lstat(file);return [file,s.size,s.mtimeMs,s.ino,s.isSymbolicLink()].join(':');}catch{return file+':-';}}))].join('|');
 }
 async get(profile:string,signal?:AbortSignal){
  const stamp=await this.stamp(profile),hit=this.cached.get(profile);
  if(hit?.stamp===stamp)return hit.value;
  const value=await this.read(profile,signal);
  this.cached.set(profile,{stamp,value});return value;
 }
}
