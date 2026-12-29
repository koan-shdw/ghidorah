// An app's own window (Koan 2026-12-29: right-click an app, Open in, New window; his pick Version 7). A chat's own
// window with the chat list beside it, showing that app's chats alone. The app heads the list: its icon, its name with
// its stage and chats, whether its folder is pushed, and four counts that keep their places. A click on a chat shows it
// beside the list; a double-click on the icon shows the app's page where the chat was.
import React,{useEffect,useMemo,useState} from 'react';
import {AppOverview} from './app-overview';
import {errorText} from './error-text';
import type {SavedApp} from './saved-apps';
import {chatState,chatUnread,turnsByChat} from './sidebar';
import {SidebarPanel} from './sidebar-panel';
import {heldRevision,subscribeState,takeState} from './state-feed';
import type {Chat,Snapshot} from './types';
import {useWindowTitle} from './window-title';

const api=window.desktop;
type Count={id:'working'|'waiting'|'todos'|'updates';label:string;count:number;tip:string;run:()=>void};

/** The app at a glance, where the main window's list has the Apps tiles. */
function AppHead({app,state,chatId,show,page}:{app:SavedApp;state:Snapshot;chatId:string;show:(id:string)=>void;page:()=>void}){
 const turns=useMemo(()=>turnsByChat(state.turns),[state.turns]);
 const chats=state.chats.filter(chat=>app.chatIds.includes(chat.id)&&!chat.archived&&!chat.sideSourceId&&!chat.parentChatId);
 const working=chats.filter(chat=>chatState(chat,turns)==='Working'),waiting=chats.filter(chat=>chatState(chat,turns)==='Needs input'),unread=chats.filter(chat=>chatUnread(chat,turns)).length;
 // A count's click shows a chat in that state: the next one after the chat shown, so repeated clicks go round them.
 const next=(rows:Chat[])=>{const row=rows[(rows.findIndex(chat=>chat.id===chatId)+1)%rows.length];if(row)show(row.id);};
 const counts:Count[]=[
  {id:'working',label:'Working',count:working.length,tip:working.length?'Show the chat that is working':'No chat of this app is working',run:()=>next(working)},
  {id:'waiting',label:'Needs you',count:waiting.length,tip:waiting.length?'Show the chat that needs you':'No chat of this app needs you',run:()=>next(waiting)},
  {id:'todos',label:'To-dos',count:(app.todos||[]).filter(todo=>!todo.done).length,tip:"Open the app's to-dos",run:page},
  {id:'updates',label:'Updates',count:(app.updates||[]).filter(idea=>idea.status==='new').length,tip:"Open the app's latest updates",run:page},
 ];
 return <section className="saved-apps app-window-head" aria-label={app.name}>
  <div className="app-window-top">
   <span className="saved-app-icon" role="button" tabIndex={0} title="Double-click for the app's page" aria-label={app.name+': open the app’s page'} onDoubleClick={page} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();page();}}}>{app.icon?<img alt="" src={app.icon} draggable={false}/>:<span>{app.name.slice(0,2).toUpperCase()}</span>}</span>
   <div className="app-window-name"><strong title={app.name}>{app.name}</strong><small>{[app.stage,chats.length+(chats.length===1?' chat':' chats'),unread&&unread+' unread'].filter(Boolean).join(' · ')}</small></div>
   {app.light&&<span className="app-window-push" title={app.light.text}><i className={'app-light '+app.light.state} aria-hidden="true"/>{app.light.state==='pushed'?'Pushed':'Not pushed'}</span>}
  </div>
  <div className="app-window-stats">{counts.map(({id,label,count,tip,run})=><button type="button" key={id} className={'app-window-stat is-'+id+(count?' is-on':'')} title={tip} aria-label={count+' '+label+'. '+tip} onClick={run}><b>{count}</b><span>{label}</span></button>)}</div>
 </section>;
}

export function AppWindow({appId,chat}:{appId:string;
 /** The chat as its own window shows it (ui.tsx, SideJob). `terminal` rises when its terminal is asked for. */chat:(chatId:string,terminal:number)=>React.ReactNode}){
 const [state,setState]=useState<Snapshot|null>(null),[page,setPage]=useState(false),[error,setError]=useState(''),[terminal,setTerminal]=useState<{chatId:string;n:number}|null>(null);
 useEffect(()=>{const stop=subscribeState(setState);void api.invoke('state',{window:true,rev:heldRevision()}).then(takeState).catch(()=>{});return stop;},[]);
 const app=state?.savedApps?.find(entry=>entry.id===appId),chatId=state?.appWindow?.chatId||'',current=state?.chats.find(row=>row.id===chatId),paged=page||!chatId;
 useWindowTitle(app&&(current&&!paged?app.name+' · '+current.title:app.name));
 if(!state||!app)return <div className="app-window"/>;
 // The window moves to a chat of the list. One open in another window stays there and comes forward instead.
 async function show(id:string){
  setError('');
  try{const result=await api.invoke('appWindowChat',{chatId:id});if(result?.elsewhere)return false;takeState(await api.invoke('state',{window:true,rev:heldRevision()}));setPage(false);return true;}
  catch(error){setError(errorText(error));return false;}
 }
 const choose=(id:string)=>{setTerminal(null);void show(id);};
 async function call(method:string,args?:any){return api.invoke(method,args);}
 const buttons=<span className="app-window-buttons"><button aria-label="Minimize app window" onClick={()=>void api.invoke('window',{action:'minimize'})}>−</button><button aria-label="Close app window" title="Close this window; work keeps running" onClick={()=>void api.invoke('window',{action:'close'})}>×</button></span>;
 const head=<><AppHead app={app} state={state} chatId={paged?'':chatId} show={choose} page={()=>setPage(true)}/>{error&&<div className="sidebar-error" role="alert">{error}<button aria-label="Dismiss" onClick={()=>setError('')}>×</button></div>}</>;
 return <div className="app-window">
  <SidebarPanel solo={{head}} appFilter={appId} state={state} selected={paged?'':chatId} choose={choose} call={call}
   create={async groupId=>{const id=await api.invoke('addProject',{groupId});if(id){setTerminal(null);await show(id);}}}
   terminal={id=>void show(id).then(shown=>{if(shown)setTerminal(previous=>({chatId:id,n:(previous?.n||0)+1}));})}
   selectApp={()=>{}} split={()=>{}} pane={()=>{}} worktree={()=>{}} worktreeKept={()=>{}} settings={()=>{}}/>
  {chatId&&<div className="app-window-chat" hidden={paged}>{chat(chatId,terminal?.chatId===chatId?terminal.n:0)}</div>}
  {paged&&<AppOverview key={appId} app={app} state={state} choose={choose} notice={setError} call={api.invoke} back={current?{title:current.title,go:()=>setPage(false)}:null} bar={buttons}/>}
 </div>;
}
