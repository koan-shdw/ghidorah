// voices: the saved voices and the voice that speaks replies (Koan 2026-11-15); module state stays in main.ts.
import {backend,claude,emit,heldZyphraKey,holdZyphraKey,installing,pluginRuntime,pluginsChanging,quitting,store,voiceInstall,voiceProgress} from '../main';
import {modelLabel} from '../models';
import type {NativePluginInstall} from '../native-plugins';
import {picker} from '../pickers';
import {readReplyEngine} from '../reply-engines';
import {NO_PLACES,ROOM_TILES,roomChats,roomDoing,roomModels,roomPlaces,roomSaid,type RoomView} from '../room';
import {spokenText} from '../spoken-text';
import type {SavedApp} from '../saved-apps';
import type {Approval,Chat,ToolCall,Turn} from '../types';
import {chatVoices,readVoices,voiceForChat,type VoicesRow,type VoicesView} from '../voices';
import {ZYPHRA_URL} from '../zonos-speaker';
import {availableModels} from './models';
import {chatSelector,decisionEngine} from './pickers';
import {featureInstalled} from './remote';
import {listeningView,voiceTestEndpoint} from './voice';

export function voicesRow():VoicesRow{return store.all<any>('settings').find(row=>row.id==='voices')||{id:'voices'};}
/** Kokoro's packages are in the runtime folder and its model passed its check on the last Install. */
export function voicesInstalled(){return featureInstalled('voices')&&voicesRow().installed===true;}
/** A voice installed before its Japanese reader existed (Koan 2026-12-16) picks the reader up by itself, once a start.
 * The new runtime folder is made beside the one in use and holds nothing up: the voice speaks as before until it is
 * there, and goes on so when it cannot be had. An install or a plugin change meanwhile wins; the next start tries again. */
export async function addJapaneseReader(){
 if(!voicesInstalled()||featureInstalled('voices-japanese')||installing||pluginsChanging)return;
 const before=pluginRuntime() as any,features=[...new Set([...before.features,'voices-japanese'])];
 try{
  const runtime=await backend.host('plugin_runtime_prepare',{sources:store.all<NativePluginInstall>('native-plugin').filter(row=>row.enabled&&row.hermes).map(row=>row.directory),features},undefined,features.includes('speech-gpu')?2700000:undefined);
  if(quitting||installing||pluginsChanging||(pluginRuntime() as any)?.hash!==before.hash)return;
  store.put('settings',{id:'plugin-runtime',runtime});emit();
 }catch(error){console.warn('The voice\'s Japanese reader was not added:',backend.scrubber.text(String(error)).slice(0,600));}
}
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
 const places=roomSettings(),apps=store.all<SavedApp>('saved-app'),voiceOf=(chat:Chat)=>voiceForChat(voices,chat).name;
 const chats=roomChats(state.chats,state.turns,apps,voiceOf,ROOM_TILES,modelsOf,places),shown=new Set(chats.map(chat=>chat.id));
 // Swap for lists the next recent chats; those removed are listed apart, so one can be brought back.
 const spare=roomChats(state.chats,state.turns,apps,voiceOf,ROOM_TILES+8,undefined,places).filter(chat=>!shown.has(chat.id)).slice(0,8);
 const removed=roomChats(state.chats.filter(chat=>places.out.includes(chat.id)),state.turns,apps,voiceOf,8,undefined,NO_PLACES);
 // A working chat says the step it is on (the Thinking pill).
 const approvals=store.all<Approval>('approval'),stepsOf=(turnId:string)=>store.where<ToolCall>('tool','turnId',turnId);
 // ...and its newest update line, shown on the stage and said when nothing else is (Koan 2026-12-20).
 for(const chat of chats)if(chat.state==='working'){const turns=state.turns.filter(turn=>turn.chatId===chat.id);chat.doing=roomDoing(turns,stepsOf,approvals);chat.said=roomSaid(turns,spokenText);}
 return {chats,engine:voices.engine,listening:!!listeningView().engine,onTop:(voicesRow() as {roomOnTop?:unknown}).roomOnTop===true,updates:roomUpdates(),places,spare,removed,voices:voices.list.map(({id,name})=>({id,name}))};
}
/** How the Room is set out (room.ts RoomPlaces), kept with the voices. */
export function roomSettings(){return roomPlaces((voicesRow() as {room?:unknown}).room);}
/** Read updates aloud (Koan 2026-12-20): a working chat's update lines are said in the Room; on unless switched off. */
export function roomUpdates(){return (voicesRow() as {roomUpdates?:unknown}).roomUpdates!==false;}
/** The chats whose replies wait until pressed: muted, or removed from the Room. */
export const roomQuiet=()=>{const places=roomSettings();return [...places.muted,...places.out];};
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
