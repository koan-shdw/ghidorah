import React,{useMemo} from 'react';
import type {Snapshot} from './types';
import type {SavedApp} from './saved-apps';
import {appsByChat} from './sidebar';

/** A small copy of an app's tile, its picture or its initials: on a chat's row, on the heading of its section and
 * before a chat's name. */
export function AppMark({app,label}:{app:SavedApp;label?:string}){return <span className="chat-app-icon" role="img" aria-label={label||app.name}>{app.icon?<img alt="" src={app.icon} draggable={false}/>:<span aria-hidden="true">{app.name.slice(0,2).toUpperCase()}</span>}</span>;}
/** A chat's apps as one mark: the first app's, and +N when the chat is in more. Goes inside a `.chat-app`. */
export function ChatAppMarks({apps}:{apps:SavedApp[]}){return <>{apps.length>0&&<AppMark app={apps[0]} label={apps.map(app=>app.name).join(', ')}/>}{apps.length>1&&<b className="chat-app-more" aria-hidden="true">+{apps.length-1}</b>}</>;}
/** The mark of a chat's app before the chat's name, where the name heads the chat (Koan 2026-12-29): the chat list's
 * own mark, so a row and its header read the same. A chat in no app gets `none` (nothing, or the main window's ⌘). */
export function ChatTitleMark({state,chatId,none=null}:{state:Pick<Snapshot,'savedApps'|'savedAppGroups'>;chatId:string|null|undefined;none?:React.ReactNode}){
 const own=useMemo(()=>chatId&&appsByChat(state.savedApps||[],state.savedAppGroups||[]).get(chatId)||[],[state.savedApps,state.savedAppGroups,chatId]);
 return own.length?<span className="chat-app chat-title-app" title={own.map(app=>app.name).join(', ')}><ChatAppMarks apps={own}/></span>:<>{none}</>;
}
