// voices: the saved voices and the voice that speaks replies (Koan 2026-11-15); module state stays in main.ts.
import {backend,claude,heldZyphraKey,holdZyphraKey,pluginRuntime,store,voiceInstall,voiceProgress} from '../main';
import {modelLabel} from '../models';
import {picker} from '../pickers';
import {readReplyEngine} from '../reply-engines';
import {ROOM_TILES,roomChats,roomModels,type RoomView} from '../room';
import type {SavedApp} from '../saved-apps';
import type {Chat,Turn} from '../types';
import {chatVoices,readVoices,voiceForChat,type VoicesRow,type VoicesView} from '../voices';
import {ZYPHRA_URL} from '../zonos-speaker';
import {availableModels} from './models';
import {chatSelector,decisionEngine} from './pickers';
import {featureInstalled} from './remote';
import {listeningView,voiceTestEndpoint} from './voice';

export function voicesRow():VoicesRow{return store.all<any>('settings').find(row=>row.id==='voices')||{id:'voices'};}
/** Kokoro's packages are in the runtime folder and its model passed its check on the last Install. */
export function voicesInstalled(){return featureInstalled('voices')&&voicesRow().installed===true;}
/** The reply engine in use (Koan 2026-11-16: Kokoro or Zonos 3 Mini) and the Zonos voice. */
export function replyEngine(){return readReplyEngine(voicesRow(),voicesInstalled());}
export function voicesView():VoicesView{
 const voices=readVoices(voicesRow()),reply=replyEngine();
 return {...voices,byChat:chatVoices(voices.list,store.all<SavedApp>('saved-app')),installed:voicesInstalled(),installing:!!voiceInstall,progress:voiceProgress,engine:reply.engine,ready:!!reply.engine,zonos:reply.zonos};
}
/** What the Room is told about the chats (room.ts): the most recently used, each with its state, its voice, and its
 * models with who picks among them (a model put on select duty, else the decision engine). */
export function roomView(state:{chats:Chat[];turns:Turn[]}):RoomView{
 const voices=voicesView(),usable=new Set(availableModels()),label=(model:string)=>modelLabel(model,claude.models),engine=picker(decisionEngine())?.short||'Jev';
 const modelsOf=(chat:Chat)=>{const selector=chatSelector(chat);return {models:roomModels(chat,label,model=>usable.has(model)),picker:selector?label(selector):engine};};
 return {chats:roomChats(state.chats,state.turns,store.all<SavedApp>('saved-app'),chat=>voiceForChat(voices,chat).name,ROOM_TILES,modelsOf),engine:voices.engine,listening:!!listeningView().engine,onTop:(voicesRow() as {roomOnTop?:unknown}).roomOnTop===true};
}
/** The apps as the Room draws them, and a short mark that changes when a name, an icon or an app's chats do: the Room
 * is sent them again then (Koan 2026-12-13: a chat linked to its app after the Room opened showed letters). */
export function roomApps(){
 const apps=store.all<SavedApp>('saved-app').map(({name,icon,chatIds})=>({name,icon,chatIds}));
 return {apps,mark:apps.map(app=>[app.name,app.icon?.length||0,app.icon?.slice(-24)||'',app.chatIds.join()].join('|')).join('\n')};
}
// A test copy may point Zyphra at a stand-in on this computer; nothing else replaces the real service.
export function zyphraEndpoint(){return voiceTestEndpoint('TRISMEGISTUS_TEST_ZYPHRA_URL')||ZYPHRA_URL;}
/** The user's Zyphra key, read from Credential Manager once and held while the app runs. */
export async function zyphraKey(){
 const held=heldZyphraKey();if(held)return held;
 const saved=await backend.host('read_key',{provider:'zyphra'});if(!saved.key)throw Error('Add your Zyphra key in Settings › Voice.');
 backend.scrubber.register(saved.key);holdZyphraKey(saved.key);return saved.key as string;
}
// The voice worker's identity: a new runtime starts a fresh worker.
export function voiceKey(){return JSON.stringify({runtime:pluginRuntime()});}
