// memory: where a chat's saved layers live, and the text a model is given for them (Koan, 2026-12-24).
// What is known about the user is one file for every chat. An app's memory is one file for every chat of the app.
// A chat with no app keeps notes of its own, and they move into the app's when it joins one.
import {backend,data,memoryCache,store} from '../main';
import {memoryContext,memoryHomes} from '../project-memory';
import {chatApp} from '../saved-apps';
import type {Chat,Project} from '../types';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const saved=(file:string)=>fs.stat(file).then(stat=>stat.isFile()&&stat.size>0,()=>false);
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
