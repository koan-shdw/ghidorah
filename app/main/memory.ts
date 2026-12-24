// memory: where a chat's saved layers live, and the text a model is given for them (Koan, 2026-12-24).
// What is known about the user is one file for every chat. An app's memory is one file for every chat of the app.
// A chat with no app keeps notes of its own, and they move into the app's when it joins one.
import {aboutYouAnswers,aboutYouChanges,aboutYouLines} from '../about-you';
import {backend,data,emit,memoryCache,store} from '../main';
import {memoryContext,memoryHomes,memoryLimits} from '../project-memory';
import {redactPastedKeys} from '../redaction';
import {chatApp,type SavedApp} from '../saved-apps';
import type {Chat,Project} from '../types';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const saved=(file:string)=>fs.stat(file).then(stat=>stat.isFile()&&stat.size>0,()=>false);
const plainId=/^[A-Za-z0-9-]{1,80}$/;
/** The Memory page: every line saved about the user and for each app, with how much fits. */
export async function memoryLayers(){
  const apps=store.all<SavedApp>('saved-app').filter(app=>plainId.test(app.id)),layers=await backend.host('memory_layers',{apps:apps.map(app=>app.id)});
  return {limits:memoryLimits,user:layers.user as string[],apps:apps.map(app=>({id:app.id,name:app.name,icon:app.icon||'',lines:(layers.apps?.[app.id]||[]) as string[]}))};
}
/** The user's own change to the saved lines: lines added, changed or removed, about them or for one app. */
export async function memoryEdit({target,app,operations}:any){
  if(target!=='user'&&!(target==='app'&&typeof app==='string'&&store.all<SavedApp>('saved-app').some(row=>row.id===app&&plainId.test(app))))throw Error('Choose whose memory to change.');
  if(!Array.isArray(operations)||!operations.length||operations.length>50)throw Error('Nothing to change.');
  const changes=operations.map((row:any)=>{
    if(!['add','replace','remove'].includes(row?.action)||row.action!=='add'&&typeof row.old!=='string'||row.action!=='remove'&&(typeof row.content!=='string'||row.content.length>2000))throw Error('That change cannot be made.');
    if(row.action!=='remove'&&(backend.scrubber.text(row.content)!==row.content||redactPastedKeys(row.content)!==row.content))throw Error('Keep keys and passwords out of memory: every chat reads these lines.');
    return {action:row.action,...(row.action!=='add'?{old:row.old}:{}),...(row.action!=='remove'?{content:row.content}:{})};
  });
  const result=await backend.host('memory_layer_edit',{target,...(target==='app'?{app}:{}),operations:changes,limit:target==='user'?memoryLimits.user:memoryLimits.memory});
  return {success:!!result.success,error:result.success?'':String(result.error||'The change was not saved.'),lines:result.entries as string[]};
}
const aboutYouRow=()=>store.all<any>('settings').find(row=>row.id==='about-you');
/** The answers to the three questions as last given, for the setup step and the Memory page. */
export const aboutYou=()=>aboutYouAnswers(aboutYouRow());
/** Saves the answers and their lines: the lines the last answers saved are replaced, the others stay. */
export async function aboutYouSave(value:any){
  const answers=aboutYouAnswers(value),next=aboutYouLines(answers),before:string[]=aboutYouRow()?.lines||[];
  const current=(await backend.host('memory_layers',{apps:[]})).user as string[],changes=aboutYouChanges(before,next,current);
  const result=changes.length?await memoryEdit({target:'user',operations:changes}):{success:true,error:'',lines:current};
  if(result.success){store.put('settings',{id:'about-you',...answers,lines:next});emit();}
  return result;
}
const profileHome=(profile:string)=>path.join(data,'hermes','profiles',profile);
// A job, an agent or a side chat reads the memory of the chat it came from.
function rootChat(chat:Chat){
  const seen=new Set<string>();
  while((chat.parentChatId||chat.sideSourceId)&&!seen.has(chat.id)){seen.add(chat.id);const next=store.find<Chat>('chat',(chat.parentChatId||chat.sideSourceId)!);if(!next)break;chat=next;}
  return chat;
}
/** Points the chat's Hermes profile at its app's memory and the user's (memory-dirs.json), and returns the app. */
export async function placeMemory(chat:Chat,project:Project){
  const app=chatApp(store,rootChat(chat).id),text=JSON.stringify(memoryHomes(path.join(data,'hermes'),app?.id)),file=path.join(profileHome(project.profile),'memory-dirs.json');
  // Read on every message, so the file is what main wrote: a chat moved to another app, or a file changed by
  // anything else, is put right before a model reads or writes memory.
  if(await fs.readFile(file,'utf8').catch(()=>null)!==text){
    const temporary=file+'.'+randomUUID()+'.tmp';
    try{
      await fs.writeFile(temporary,text);
      // The memory tools read this file; Windows refuses a rename over a file another process has open.
      for(let attempt=0;;attempt++){
        try{await fs.rename(temporary,file);break;}
        catch(error:any){if(attempt>=20||!['EPERM','EACCES','EBUSY'].includes(error?.code))throw error;await new Promise(done=>setTimeout(done,50));}
      }
    }finally{await fs.rm(temporary,{force:true});}
  }
  return app;
}
// What a chat saved on its own before memory was shared. Its notes about the user stay where they are: each was
// written for one chat, and the layer every chat reads is filled by the user's own word.
const ownNotes=(profile:string)=>saved(path.join(profileHome(profile),'memories','MEMORY.md'));
/** The memory text for a chat's next message. What the chat saved on its own before memory was shared moves into
 *  its app's memory first, once, and its own file is kept beside it. */
export async function chatMemory(chat:Chat,project:Project,signal?:AbortSignal){
  const app=await placeMemory(chat,project);
  if(app&&await ownNotes(project.profile))await backend.host('project_memory',{profile:project.profile,name:'adopt_project_memory'},signal);
  return memoryContext(await memoryCache.get(project.profile,signal),app?.name);
}
/** At start: the notes every chat saved on its own reach its app's memory, oldest chat first, so a chat that is
 *  never opened again still hands over what it knew. */
export async function adoptMemories(){
  const profiles:string[]=[];
  for(const chat of store.all<Chat>('chat')){
    const project=store.find<Project>('project',chat.projectId);
    if(!project||profiles.includes(project.profile)||!await ownNotes(project.profile))continue;
    if(await placeMemory(chat,project))profiles.push(project.profile);
  }
  if(profiles.length)await backend.host('project_memory_adopt',{profiles});
  return profiles.length;
}
