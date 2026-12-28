// The app's one line of voices, where a window shows it (Koan 2026-12-12; his pick: version 6 of the Room mockup).
// The mark sits in every chat's title bar while something speaks or waits: who has the floor, how many wait, and the
// list under the pointer. A click opens the Room (room-window.tsx), which is built from the same parts.
import React,{useRef,useState,useSyncExternalStore} from 'react';
import {Icon} from './kit';
import type {SavedApp} from './saved-apps';
import type {LineRow,LineView} from './voice-line';
import './voice-line.css';

type Call=(method:string,args?:any)=>Promise<any>;
const EMPTY:LineView={speaking:null,paused:null,waiting:[],aside:[],heard:[],held:false,quiet:false,turns:true,rate:1,next:''};
let view=EMPTY,watching=false;
const listeners=new Set<()=>void>();
function watch(listener:()=>void){
 listeners.add(listener);
 if(!watching){
  watching=true;
  const set=(next:LineView)=>{view=next;for(const each of listeners)each();};
  window.desktop.onLine(set);void window.desktop.invoke('lineState',{}).then(set).catch(()=>{});
 }
 return()=>{listeners.delete(listener);};
}
/** The line as main last told it: every window sees the same one. */
export function useLine(){return useSyncExternalStore(watch,()=>view);}

/** Five bars that move while a voice speaks. */
export function LineWave({still=false}:{still?:boolean}){return <span className={'line-wave'+(still?' is-still':'')} aria-hidden="true"><i/><i/><i/><i/><i/></span>;}
/** A chat's picture in the line: its app's icon, or two letters of the app (or the chat) on the house tile. A side
 * chat is in no app's list of chats but is called by its parent's app, so the app is also found by that name. */
export function LineTile({chatId,name,apps,size}:{chatId:string;name:string;apps?:Pick<SavedApp,'name'|'icon'|'chatIds'>[];size:number}){
 const app=apps?.find(row=>row.chatIds.includes(chatId))||apps?.find(row=>row.name===name);
 return <span className="line-tile" style={{'--line-tile':size+'px',fontSize:Math.round(size*0.58)} as React.CSSProperties} aria-hidden="true"><span className="chat-app-icon">{app?.icon?<img alt="" src={app.icon} draggable={false}/>:<span>{(app?.name||name||'?').slice(0,2).toUpperCase()}</span>}</span></span>;
}
/** What the line calls a row: its app and its chat, or the chat alone. */
export const lineName=(row:LineRow)=>row.app?row.app+' · '+row.title:row.title;

export function VoiceLineMark({apps,call}:{apps?:SavedApp[];call:Call}){
 const line=useLine(),pill=useRef<HTMLButtonElement>(null),[at,setAt]=useState<{top:number;right:number}|null>(null);
 const speaking=line.speaking,waiting=line.waiting;
 if(!speaking&&!waiting.length)return null;
 const live=!!speaking,text=line.quiet?'Listening':line.held&&!speaking?'Held · '+waiting.length:waiting.length?waiting.length+' waiting':'Speaking';
 // The list is laid over the window from the mark's place: the title bar clips what hangs out of it.
 const place=()=>{const box=pill.current?.getBoundingClientRect();if(box)setAt({top:box.bottom,right:Math.max(8,window.innerWidth-box.right)});};
 return <div className={'line-mark'+(live?' is-speaking':'')+(line.quiet?' is-quiet':'')} onPointerEnter={place} onFocus={place}>
  <button ref={pill} type="button" className="line-pill" aria-label={'Voices: '+text+'. Open the Room'} title="Open the Room" onClick={()=>void call('roomOpen').catch(()=>{})}>
   <LineWave still={!live}/>
   <span className="line-tiles">{[...(speaking?[speaking]:[]),...waiting].slice(0,4).map(row=><LineTile key={row.id} chatId={row.chatId} name={row.app||row.title} apps={apps} size={18}/>)}</span>
   <span>{text}</span>
  </button>
  {at&&<div className="line-pop" style={{top:at.top,right:at.right}}><div className="line-pop-panel" role="group" aria-label="Voices: speaking and waiting">
   {speaking&&<><h3>Speaking</h3><LineItem row={speaking} apps={apps}/></>}
   {!!waiting.length&&<><h3>{line.held?'Held':'Up next'}</h3>{waiting.map((row,index)=><LineItem key={row.id} row={row} apps={apps} order={index+1}/>)}</>}
   <div className="line-pop-actions">
    <button type="button" onClick={()=>void call('lineHold',{on:!line.held}).catch(()=>{})}><Icon name={line.held?'play':'pause'}/>{line.held?'Carry on':'Hold the line'}</button>
    <button type="button" disabled={!speaking} onClick={()=>void call('lineSkip').catch(()=>{})}><Icon name="skip"/>Skip</button>
   </div>
  </div></div>}
 </div>;
}
function LineItem({row,apps,order}:{row:LineRow;apps?:SavedApp[];order?:number}){
 return <div className="line-item">{order?<span className="line-order">{order}</span>:null}<LineTile chatId={row.chatId} name={row.app||row.title} apps={apps} size={22}/><span className="line-item-name">{lineName(row)}</span></div>;
}
