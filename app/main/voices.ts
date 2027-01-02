// voices: the saved voices and the voice that speaks replies (Koan 2026-11-15); module state stays in main.ts.
import {backend,claude,emit,heldZyphraKey,holdZyphraKey,installing,line,pluginRuntime,pluginsChanging,quitting,store,voiceInstall,voiceProgress} from '../main';
import {modelLabel} from '../models';
import type {NativePluginInstall} from '../native-plugins';
import {picker} from '../pickers';
import {readReplyEngine} from '../reply-engines';
import {activeAgents} from '../activity';
import {linkParts,NO_PLACES,ROOM_TILES,roomAsk,roomAsked,roomChats,roomDoing,roomLast,roomModels,roomPlaces,roomSaid,roomSince,roomWriting,stillOut,takeOut,type RoomChat,type RoomLink,type RoomView} from '../room';
import {spokenLinks,spokenPictures,spokenPieces,spokenText} from '../spoken-text';
import type {SavedApp} from '../saved-apps';
import type {Approval,Chat,Snapshot,ToolCall,Turn} from '../types';
import {chatVoices,readVoices,voiceForChat,type VoicesRow,type VoicesView} from '../voices';
import {ZYPHRA_URL} from '../zonos-speaker';
import {availableModels} from './models';
import {chatSelector,classifierActive,decisionEngine} from './pickers';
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
// How a chat's last reply begins, the web links in those words and the pictures and pages it shows (the first, and
// the others), kept by the reply: a reply is cut into pieces once.
const roomHeads=new Map<string,{key:string;head:string;links?:RoomLink[];face?:RoomChat['face']}>();
function roomHead(chatId:string,turns:Turn[]){
 // The newest reply with any text names the entry; only a new one is cut into pieces (and passed over when it has
 // nothing a voice would read).
 const newest=roomLast(turns,text=>!!text.trim()),key=newest.turnId+' '+newest.text.length,held=roomHeads.get(chatId);
 if(held?.key===key)return held;
 const last=roomLast(turns,text=>spokenPieces(text).length>0);
 // (The first piece alone is often one short sentence, "Done.", so the head runs on over the pieces after it.)
 const pictures=last.turnId?[...new Set(spokenPictures(last.text).map(row=>row.href))]:[],picture=pictures.length?{href:pictures[0]}:undefined,head=last.turnId?spokenPieces(last.text).slice(0,6).join(' ').replace(/\s+/g,' ').trim():'';
 const shown=head.length>280?head.slice(0,279).replace(/\s+\S*$/,'')+'…':head,links=shown?linkParts(shown,spokenLinks(last.text)).filter((part):part is RoomLink=>typeof part!=='string'):[];
 const next={key,head:shown,...(links.length?{links}:{}),...(picture?{face:{turnId:last.turnId,href:picture.href,...(pictures.length>1?{more:pictures.slice(1)}:{})}}:{})};
 if(roomHeads.size>200)roomHeads.clear();roomHeads.set(chatId,next);return next;
}
export function roomView(state:Pick<Snapshot,'chats'|'turns'|'jobChats'|'approvals'|'background'>):RoomView{
 const voices=voicesView(),usable=new Set(availableModels()),label=(model:string)=>modelLabel(model,claude.models),engine=picker(decisionEngine())?.short||'Jev';
 // picker: who picks for the chat, a model on select duty or the picker that is switched on. With neither the chat's
 // own model answers and is the one that is on (snapshot.ts puts it on the chat as standing).
 const picks=classifierActive(),modelsOf=(chat:Chat)=>{const selector=chatSelector(chat);return {models:roomModels(chat,label,model=>usable.has(model)),picker:selector?label(selector):picks?engine:''};};
 const places=roomSettings(),apps=store.all<SavedApp>('saved-app'),voiceOf=(chat:Chat)=>voiceForChat(voices,chat).name;
 const chats=roomChats(state.chats,state.turns,apps,voiceOf,ROOM_TILES,modelsOf,places),shown=new Set(chats.map(chat=>chat.id));
 // Swap for lists the next recent chats; those taken out are listed apart, so one can be brought back.
 const spare=roomChats(state.chats,state.turns,apps,voiceOf,ROOM_TILES+8,undefined,places).filter(chat=>!shown.has(chat.id)).slice(0,8);
 const removed=roomChats(state.chats.filter(chat=>places.out.some(row=>row.id===chat.id)),state.turns,apps,voiceOf,20,undefined,NO_PLACES);
 // A working chat says the step it is on (the Thinking pill).
 const approvals=store.all<Approval>('approval'),stepsOf=(turnId:string)=>store.where<ToolCall>('tool','turnId',turnId);
 // ...and its newest update line, shown on the stage and said when nothing else is (Koan 2026-12-20).
 // What each card shows (Koan 2026-12-22, the wall of cards): what he last asked it, how its last reply begins with
 // its first picture, since when it works, its agents, and what it is stopped on until he answers. A chat's waiting
 // approval is its own or one of its agents'.
 const byChat=new Map<string,Turn[]>(chats.map(chat=>[chat.id,[]]));
 for(const turn of state.turns)byChat.get(turn.chatId)?.push(turn);
 for(const chat of chats){
  const turns=byChat.get(chat.id)!,last=roomHead(chat.id,turns),asked=roomAsked(turns);
  if(asked)chat.asked=asked;if(last.head)chat.head=last.head;if(last.links)chat.links=last.links;if(last.face)chat.face=last.face;
  if(chat.state==='quiet')continue;
  const since=roomSince(turns),reply=roomWriting(turns);if(since)chat.since=since;if(reply)chat.reply=reply;
  if(chat.state==='working'){chat.doing=roomDoing(turns,stepsOf,approvals);chat.said=roomSaid(turns,spokenText);}
  const agents=activeAgents({...state,approvals},chat.id);
  if(agents.length)chat.agents=agents.slice(0,8).map(agent=>({name:agent.name.replace(/\s+/g,' ').trim().slice(0,80),step:(agent.step||(agent.status==='waiting'?'Waiting for you':'Working')).slice(0,120),since:agent.since,...(agent.status==='waiting'?{waiting:true}:{})}));
  const own=new Set(turns.map(turn=>turn.id)),waiting=approvals.find(row=>row.status==='pending'&&own.has(row.turnId))||approvals.find(row=>row.status==='pending'&&agents.some(agent=>agent.approvalId===row.id));
  if(waiting){const turn=state.turns.find(row=>row.id===waiting.turnId),at=turn?.stageSince||turn?.created;chat.ask={...roomAsk(waiting),...(at?{since:at}:{})};}
 }
 return {chats,engine:voices.engine,listening:!!listeningView().engine,onTop:(voicesRow() as {roomOnTop?:unknown}).roomOnTop===true,updates:roomUpdates(),places,spare,removed,voices:voices.list.map(({id,name})=>({id,name}))};
}
/** How the Room is set out (room.ts RoomPlaces), kept with the voices. */
export function roomSettings(){return roomPlaces((voicesRow() as {room?:unknown}).room);}
/** A chat taken out of the Room is back the moment it is used again: a message sent in it, from any window, or
 * anything else that starts a turn there (the Room always shows the latest chats). It then comes off the saved list,
 * as does one archived or deleted meanwhile. True when somebody came back. */
export function roomReturns(){
 const places=roomSettings();if(!places.out.length)return false;
 const out=stillOut(places.out,id=>store.find<Chat>('chat',id),store.whereIn<Turn>('turn','chatId',places.out.map(row=>row.id)));
 if(out.length===places.out.length)return false;
 // What the line holds of a chat that is back (a reply that came while it was out, and waited unread) counts as
 // heard, as on the day it was taken out: an old reply is not read aloud the moment he writes to the chat again.
 for(const row of places.out)if(!out.includes(row))line.done(row.id);
 store.put('settings',{...voicesRow(),room:{...places,out}});return true;
}
/** A chat leaves the Room until it is used again (Remove from the Room, and the old chat of a handover once that is
 * closed, Koan 2026-12-28): it gives up its seat, and what of it is in the line counts as heard. */
export function roomLeave(chatId:string){
 const places=roomSettings();
 store.put('settings',{...voicesRow(),room:{...places,out:takeOut(places.out,chatId,Date.now()),kept:places.kept.filter(id=>id!==chatId),held:places.held.filter(row=>row.id!==chatId)}});
 line.done(chatId);tellQuiet();
}
/** Read updates aloud (Koan 2026-12-20): a working chat's update lines are said in the Room; on unless switched off. */
export function roomUpdates(){return (voicesRow() as {roomUpdates?:unknown}).roomUpdates!==false;}
/** The chats whose replies wait until pressed: muted, or taken out of the Room. */
export const roomQuiet=()=>{const places=roomSettings();return [...places.muted,...places.out.map(row=>row.id)];};
// Before the windows are told of a change (emit): the chats used since they were taken out come back, and the line is
// told who is quiet when that list has changed, so a chat that is back speaks again. Nothing is read when no row was
// written since the last look.
let quietAt=-1,quietTold='';
export function tellQuiet(){
 if(store.revision===quietAt)return;
 roomReturns();quietAt=store.revision;
 const quiet=roomQuiet(),mark=quiet.join();if(mark===quietTold)return;quietTold=mark;line.mute(quiet);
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
