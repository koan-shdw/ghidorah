// The Room (Koan 2026-12-12; his pick: version 6 of the mockup, with Lift): one window for every chat's voice. It shows
// the app's one line of voices (voice-line.ts) as a call: the chat that has the floor large, the others as tiles, and a
// Talk button that sends what is said to the chat picked. This file is what the Room is told about the chats and how
// it sets out its tiles; no Electron and no React here.
import {chatState,chatUpdated,turnsByChat} from './sidebar';
import type {SavedApp} from './saved-apps';
import {activityInfo} from './tool-words';
import type {Approval,Chat,ToolCall,Turn} from './types';
import type {LineRow,LineView} from './voice-line';

/** A model a chat may answer with, as the Room's model box lists it (Koan 2026-12-15, his pick of the mockup's version
 * 7). on: it answers the chat's next message, picked in its message box or always used. usable: it is connected and
 * not held by a limit. */
export interface RoomModel {id:string;label:string;on:boolean;usable:boolean}
/** A chat as the Room shows it. state: working (a reply is being written), needs (it waits for the owner), or quiet.
 * models: the chips of its message box. picker: who chooses the model when none of them is on. */
// doing: what a working chat is on now, for the Room's Thinking pill. said: its newest update line, and turnId the
// message it belongs to.
export interface RoomChat {id:string;title:string;app:string;voice:string;state:'working'|'needs'|'quiet';models:RoomModel[];picker:string;doing?:string;said?:{text:string;turnId:string}}
const LIVE=['dispatching','running','waiting','stopping'];
/** A working chat's newest update line (Koan 2026-12-20: the lines written while it works, "Adding the themes now",
 * shown and said in the Room): the last paragraph written so far of the reply being written, as the voice would say
 * it. Undefined when nothing of it is being written or it has written nothing yet. speak: a reply's words as spoken
 * (spoken-text.ts), passed in so this file stays without it. */
export function roomSaid(turns:Turn[],speak:(markdown:string)=>string){
 const turn=turns.filter(row=>!row.parentTurnId&&LIVE.includes(row.status)).sort((a,b)=>b.created-a.created)[0];if(!turn)return undefined;
 const written=[turn.interimText,turn.text].filter(Boolean).join('\n\n').trim(),last=written.split(/\n\s*\n/).map(part=>speak(part).replace(/\s+/g,' ').trim()).filter(Boolean).at(-1);
 return last?{text:last.length>240?last.slice(0,239).replace(/\s+\S*$/,'')+'…':last,turnId:turn.id}:undefined;
}
/** What a chat is on now (Koan 2026-12-19, the Room's Thinking pill): the newest step of its reply in its chat's
 * words (the one running, else the last one), or what the reply waits for; '' when nothing of it is being written.
 * stepsOf: the tool steps of a message. */
export function roomDoing(turns:Turn[],stepsOf:(turnId:string)=>ToolCall[],approvals:Pick<Approval,'turnId'|'status'|'method'>[]){
 const turn=turns.filter(row=>!row.parentTurnId&&LIVE.includes(row.status)).sort((a,b)=>b.created-a.created)[0];if(!turn)return '';
 if(turn.status==='stopping')return 'Stopping…';
 const pending=approvals.filter(row=>row.turnId===turn.id&&row.status==='pending');
 if(pending.length)return pending.every(row=>row.method.startsWith('clarify'))?'Waiting for your answer':'Waiting for approval';
 if(turn.status==='dispatching')return turn.preparation||'Preparing reply';
 if(turn.activity==='Compressing context')return turn.activity;
 const steps=[turn.id,...(turn.jobs||[])].flatMap(stepsOf).map(tool=>({tool,...activityInfo(tool)})).filter(step=>!step.internal).sort((a,b)=>(b.tool.started||0)-(a.tool.started||0));
 return (steps.find(step=>step.tool.status==='running')||steps[0])?.words||turn.activity||'Waiting for model';
}
/** A chat's models as its message box shows them: on for the one always used and for those picked. */
export function roomModels(chat:Pick<Chat,'pool'|'selectedModels'|'selected'|'lockedModel'>,label:(model:string)=>string,usable:(model:string)=>boolean):RoomModel[]{
 const picks=chat.selectedModels||(chat.selected?['deepseek-flash']:[]);
 return (chat.pool||[]).map(id=>({id,label:label(id),on:id===chat.lockedModel||picks.includes(id),usable:usable(id)}));
}
/** What the model box says: the model that answers, how many when several do, or who picks when none is on. */
export function modelSummary(chat:Pick<RoomChat,'models'|'picker'>){const on=chat.models.filter(model=>model.on);return on.length===1?on[0].label:on.length?on.length+' models':chat.picker+' picks';}
/** Picking one model in the Room's box: it alone answers the chat from now on, as if its chip alone were picked in the
 * chat's message box; null hands the choice back to the picker. A chat that always used a model (Always use) always
 * uses the picked one instead, or none. */
export function pickRoomModel(chat:Pick<Chat,'lockedModel'>,model:string|null):Pick<Chat,'selectedModels'|'selected'|'lockedModel'>{
 return {selectedModels:model?[model]:[],selected:model==='deepseek-flash',...(chat.lockedModel&&chat.lockedModel!==model?{lockedModel:model}:{})};
}
/** How the owner has set out the Room from its tile menu (Koan 2026-12-19, his pick: V3 of the mockup). kept: chats
 * that keep their seat however stale; out: chats removed, left out (and not read aloud) until brought back; invited:
 * chats brought in by Swap for; muted: chats whose replies wait until pressed; seats: the seats' order, as Move to
 * seat left it. */
export interface RoomPlaces {kept:string[];out:string[];invited:string[];muted:string[];seats:string[]}
export const NO_PLACES:RoomPlaces={kept:[],out:[],invited:[],muted:[],seats:[]};
/** The places as saved, cleaned: chat ids only, each once. */
export function roomPlaces(value:any):RoomPlaces{
 const ids=(list:unknown)=>Array.isArray(list)?[...new Set(list.filter((id):id is string=>typeof id==='string'&&id.length>0&&id.length<=80))].slice(0,60):[];
 return {kept:ids(value?.kept),out:ids(value?.out),invited:ids(value?.invited),muted:ids(value?.muted),seats:ids(value?.seats)};
}
/** engine: what reads replies aloud ('' when nothing is set up); listening: whether dictation is set up; onTop: the
 * Room is kept above the other windows. spare: recent chats not in the Room, for Swap for; removed: those taken out;
 * voices: the saved voices, for a chat's Voice menu. updates: a working chat's update lines are read aloud. */
export interface RoomView {chats:RoomChat[];engine:string;listening:boolean;onTop:boolean;updates?:boolean;places:RoomPlaces;spare:RoomChat[];removed:RoomChat[];voices:{id:string;name:string}[]}
export const ROOM_TILES=6;

/** The chats the Room is offered: those kept and brought in first, then the most recently used, six of them. Side
 * chats, archived chats and those removed are left out. voiceOf: the name of the voice a chat is read in. modelsOf:
 * its models and who picks among them. */
export function roomChats(chats:Chat[],turns:Turn[],apps:Pick<SavedApp,'name'|'chatIds'>[],voiceOf:(chat:Chat)=>string,limit=ROOM_TILES,modelsOf:(chat:Chat)=>Pick<RoomChat,'models'|'picker'>=()=>({models:[],picker:''}),places:RoomPlaces=NO_PLACES):RoomChat[]{
 const byChat=turnsByChat(turns),live=chats.filter(chat=>!chat.archived&&!chat.parentChatId&&!places.out.includes(chat.id)).sort((a,b)=>chatUpdated(b,byChat)-chatUpdated(a,byChat));
 const first=[...places.kept,...places.invited].map(id=>live.find(chat=>chat.id===id)).filter((chat):chat is Chat=>!!chat);
 return [...new Set([...first,...live])].slice(0,limit).map(chat=>{
  const state=chatState(chat,byChat);
  return {id:chat.id,title:chat.title,app:apps.find(app=>app.chatIds.includes(chat.id))?.name||'',voice:voiceOf(chat),state:state==='Needs input'?'needs':state==='Working'?'working':'quiet',...modelsOf(chat)};
 });
}

/** A tile: a chat, and where it stands in the line of voices. aside: its reply was left half heard and waits for the
 * chat to be pressed. order: its place among those waiting (1 is next). entry: the reply a press reads on (waiting or
 * aside). again: the reply Play again reads from its start (the one speaking, half heard or heard). */
export interface RoomTile extends RoomChat {stand:'speaking'|'waiting'|'aside'|'heard'|'working'|'needs'|'quiet';order:number;entry:string;again:string}
/** The Room's tiles. A tile keeps its place while the window is open (held: the places so far), so the keys 1 to 6
 * keep meaning the same chats: a chat that joins the line or becomes recent takes the place of the stalest quiet one. */
export function roomTiles(room:RoomView,line:LineView,held:string[],limit=ROOM_TILES):RoomTile[]{
 const known=new Map(room.chats.map(chat=>[chat.id,chat]));
 // A chat removed from the Room stays out even while a reply of its own waits in the line.
 const inLine:LineRow[]=[...(line.speaking?[line.speaking]:[]),...line.waiting,...line.aside].filter(row=>!room.places?.out.includes(row.chatId));
 for(const row of [...inLine,...line.heard])if(row.chatId&&!known.has(row.chatId))known.set(row.chatId,{id:row.chatId,title:row.title,app:row.app,voice:'',state:'quiet',models:[],picker:''});
 const tile=(chat:RoomChat):RoomTile=>{
  const waiting=line.waiting.findIndex(row=>row.chatId===chat.id),aside=line.aside.find(row=>row.chatId===chat.id),heard=line.heard.find(row=>row.chatId===chat.id),again=aside?.id||heard?.id||'';
  if(line.speaking?.chatId===chat.id)return {...chat,stand:'speaking',order:0,entry:'',again:line.speaking.id};
  if(waiting>=0)return {...chat,stand:'waiting',order:waiting+1,entry:line.waiting[waiting].id,again};
  if(aside)return {...chat,stand:'aside',order:0,entry:aside.id,again};
  if(chat.state!=='quiet')return {...chat,stand:chat.state,order:0,entry:'',again};
  return {...chat,stand:heard?'heard':'quiet',order:0,entry:'',again};
 };
 // Who must be shown: the line first, then the recent chats; then they are seated where they sat before.
 const wanted=[...new Set([...inLine.map(row=>row.chatId).filter(id=>known.has(id)),...room.chats.map(chat=>chat.id)])].slice(0,Math.max(limit,inLine.length));
 const seats=held.filter(id=>wanted.includes(id)),fresh=wanted.filter(id=>!seats.includes(id));
 return [...seats,...fresh].map(id=>tile(known.get(id)!));
}
