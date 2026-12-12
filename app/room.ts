// The Room (Koan 2026-12-12; his pick: version 6 of the mockup, with Lift): one window for every chat's voice. It shows
// the app's one line of voices (voice-line.ts) as a call: the chat that has the floor large, the others as tiles, and a
// Talk button that sends what is said to the chat picked. This file is what the Room is told about the chats and how
// it sets out its tiles; no Electron and no React here.
import {chatState,chatUpdated,turnsByChat} from './sidebar';
import type {SavedApp} from './saved-apps';
import type {Chat,Turn} from './types';
import type {LineRow,LineView} from './voice-line';

/** A chat as the Room shows it. state: working (a reply is being written), needs (it waits for the owner), or quiet. */
export interface RoomChat {id:string;title:string;app:string;voice:string;state:'working'|'needs'|'quiet'}
/** engine: what reads replies aloud ('' when nothing is set up); listening: whether dictation is set up; onTop: the
 * Room is kept above the other windows. */
export interface RoomView {chats:RoomChat[];engine:string;listening:boolean;onTop:boolean}
export const ROOM_TILES=6;

/** The chats the Room is offered: the most recently used, six of them. Side chats and archived chats are left out.
 * voiceOf: the name of the voice a chat is read in. */
export function roomChats(chats:Chat[],turns:Turn[],apps:Pick<SavedApp,'name'|'chatIds'>[],voiceOf:(chat:Chat)=>string,limit=ROOM_TILES):RoomChat[]{
 const byChat=turnsByChat(turns);
 return chats.filter(chat=>!chat.archived&&!chat.parentChatId).sort((a,b)=>chatUpdated(b,byChat)-chatUpdated(a,byChat)).slice(0,limit).map(chat=>{
  const state=chatState(chat,byChat);
  return {id:chat.id,title:chat.title,app:apps.find(app=>app.chatIds.includes(chat.id))?.name||'',voice:voiceOf(chat),state:state==='Needs input'?'needs':state==='Working'?'working':'quiet'};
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
 const inLine:LineRow[]=[...(line.speaking?[line.speaking]:[]),...line.waiting,...line.aside];
 for(const row of [...inLine,...line.heard])if(row.chatId&&!known.has(row.chatId))known.set(row.chatId,{id:row.chatId,title:row.title,app:row.app,voice:'',state:'quiet'});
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
