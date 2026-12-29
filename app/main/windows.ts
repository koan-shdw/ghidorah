// windows: moved out of app/main.ts unchanged (SPLIT-PLAN); module state stays in main.ts.
import {chatActivity} from '../activity';
import {chatFiles,findChatFile} from '../chat-files';
import {SavedAppWindow,SavedChatWindow,SavedJobWindow,SavedWorkspaceWindow,WorkspaceWindow,appWindows,mainVisibleChats,voiceMainChat,chatPreviews,chatWindows,claude,closingWindows,data,emit,handlers,hiddenMaximizedChats,jobWindows,previews,quitting,root,sidebar,store,win,workspaceDrafts,workspaceWindows,worktreeChanging} from '../main';
import {modelLabel} from '../models';
import {readTree,workspaceTitle,workspaceViews} from '../pane-layout';
import {removePane} from '../pane-tree';
import {Previews} from '../previews';
import type {Chat,ToolCall,Turn} from '../types';
import {WindowBounds,visibleWindowBounds} from '../window-layout';
import {readWorkspaceFile,workspacePath} from '../workspace-files';
import {defaultFolder} from './apps';
import {openChatLink,withOwner} from './sharing';
import {snapshot,toolsForChats,type WindowView} from './snapshot';
import {agentWindowActions,appWindowActions,workspaceWindowActions} from './window-actions';
import type {AppIdea} from '../app-watch';
import type {AppTodo,SavedApp} from '../saved-apps';
import {latestChat} from '../sidebar';
import {windowState,wholeWindowState} from './snapshot';
import {BrowserWindow,app,dialog,nativeImage,screen} from 'electron';
import {randomUUID} from 'node:crypto';
import path from 'node:path';

// What a chat's own window shows (snapshot.ts, windowState): its state without tools, and the turns whose tools it holds.
export function chatSnapshot(chatId:string,state:ReturnType<typeof snapshot>=snapshot({tools:false})):WindowView{
 // The chat as the main window gets it (snapshot() adds the model it stands on and its compaction), then its jobs.
 const chats=sidebar.owned(chatId).map(chat=>state.chats.find(shown=>shown.id===chat.id)||chat),owners=new Set(chats.map(c=>c.id)),turns=state.turns.filter(t=>owners.has(t.chatId)),ids=new Set(turns.map(t=>t.id));
 // The other chat of a running handover, for the bar both chats show: its title and what has been pushed, and no
 // more (its draft came too, so typing in one window redrew the other).
 const own=chats.find(c=>c.id===chatId),other=state.chats.find(c=>c.id===own?.handover?.newChatId||c.handover?.newChatId===chatId);
 const beside=other&&{id:other.id,projectId:other.projectId,title:other.title,handover:other.handover,handoverFrom:other.handoverFrom,draft:'',model:other.model,effort:other.effort,runtimeId:null,storedId:null};
 // savedApps: each app's name, icon and chats, which the line of voices draws its tiles from and the bar its mark
 // before the chat's name.
 return {state:{...state,savedApps:state.savedApps.map(({id,name,icon,chatIds})=>({id,name,icon,chatIds})),sidebar:undefined,chats:beside?[...chats,beside]:chats,projects:state.projects.filter(p=>chats.some(c=>c.projectId===p.id)),turns,approvals:state.approvals.filter(a=>owners.has(a.chatId)),background:state.background.filter(row=>owners.has(row.chatId)),goals:state.goals.filter(goal=>goal.id===chatId),sideAnswers:state.sideAnswers.filter(row=>owners.has(row.chatId)),workReview:[]},toolTurnIds:ids};
}
export function workspaceWindowState(entry:WorkspaceWindow,state:ReturnType<typeof snapshot>=snapshot({tools:false})){return {workspaceWindow:entry.info,...(['plan','tasks'].includes(entry.info.view)?{activity:chatActivity({...state,tools:toolsForChats(state,new Set([entry.info.chatId]))},entry.info.chatId)}:{}),defaultFolder:defaultFolder(),title:store.all<Chat>('chat').find(chat=>chat.id===entry.info.chatId)?.title||'Workspace'};}
export function saveWorkspaceWindows(){if(!quitting)store.put('settings',{id:'workspace-windows',windows:[...workspaceWindows.values()].filter(({window})=>!window.isDestroyed()&&!closingWindows.has(window)).map(({info,window})=>({...info,bounds:window.getNormalBounds(),maximized:window.isMaximized()||hiddenMaximizedChats.has(window)}))});}
export function openWorkspaceWindow(args:SavedWorkspaceWindow,hidden=false){
 if(!workspaceViews.includes(args?.view))throw Error('Choose a workspace view.');
 const chat=sidebar.root(args.chatId),existing=workspaceWindows.get(args.view);
 if(existing){if(existing.info.chatId!==chat.id)throw Error(workspaceTitle(args.view)+' is open for another chat. Return that window before opening this chat’s view.');existing.window.show();existing.window.focus();return;}
 if(worktreeChanging)throw Error('Wait for the working folder change to finish.');
 const directory=typeof args.directory==='string'?args.directory:'';if(defaultFolder())workspacePath(defaultFolder(),directory);else if(directory)throw Error('Choose the root working folder first.');
 if(args.view==='files'&&args.file!==undefined)readWorkspaceFile(defaultFolder(),args.file);
 if(args.view==='changes'&&args.diff){if(typeof args.diff.file!=='string'||typeof args.diff.staged!=='boolean')throw Error('Invalid diff selection.');workspacePath(defaultFolder(),path.join(directory,args.diff.file));}
 const rectangle=args.bounds,valid=rectangle&&['x','y','width','height'].every(key=>typeof rectangle[key as keyof WindowBounds]==='number'&&Number.isInteger(rectangle[key as keyof WindowBounds])&&Math.abs(rectangle[key as keyof WindowBounds])<=2147483647)&&rectangle.width>0&&rectangle.height>0;
 const bounds=visibleWindowBounds(rectangle,(valid?screen.getDisplayMatching(rectangle!):screen.getPrimaryDisplay()).workArea);
 const view=new BrowserWindow({...bounds,minWidth:450,minHeight:400,show:false,title:workspaceTitle(args.view)+' · '+chat.title,icon:nativeImage.createFromPath(path.join(app.getAppPath(),'assets/icon.png')),backgroundColor:'#141413',frame:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false}});
 const info:SavedWorkspaceWindow={view:args.view,chatId:chat.id,root:defaultFolder(),directory,...(args.view==='files'&&args.file?{file:args.file}:{}),...(args.view==='changes'&&args.diff?{diff:{file:args.diff.file,staged:args.diff.staged}}:{})};
 const entry={info,window:view,preview:new Previews(view,store,defaultFolder,[data],path.join(root,'runtime/poppler/Library/bin'),data,withOwner,openChatLink)};workspaceWindows.set(info.view,entry);
 view.webContents.setWindowOpenHandler(()=>({action:'deny'}));view.webContents.on('will-navigate',event=>event.preventDefault());
 if(info.view==='preview')(chatPreviews.get(chat.id)||previews).move(chat.id,entry.preview);
 let checking=false,discard=false;const owner=view.webContents.id;
 view.on('close',event=>{if(!quitting&&!discard&&workspaceDrafts.has(owner)){event.preventDefault();if(!checking){checking=true;void dialog.showMessageBox(view,{type:'question',message:'This workspace has unsaved edits.',detail:'Close this window and discard them?',buttons:['Keep editing','Discard and close'],defaultId:0,cancelId:0}).then(result=>{checking=false;if(result.response===1){discard=true;view.close();}});}}if(!event.defaultPrevented){recordClosingWindow(view,saveWorkspaceWindows);if(!quitting&&info.view==='preview')entry.preview.move(chat.id,chatPreviews.get(chat.id)||previews);entry.preview.closeAll();}});
 view.on('closed',()=>{workspaceDrafts.delete(owner);workspaceWindows.delete(info.view);saveWorkspaceWindows();emit();if(!quitting&&info.view==='files'&&info.file&&info.root===defaultFolder()&&store.all<Chat>('chat').some(row=>row.id===info.chatId)){win.webContents.send('open-file',{id:randomUUID(),chatId:info.chatId,root:info.root,path:info.file,directory:false,refresh:true});}if(!quitting)win.show();});
 view.on('move',saveWorkspaceWindows);view.on('resize',saveWorkspaceWindows);view.on('maximize',saveWorkspaceWindows);view.on('unmaximize',saveWorkspaceWindows);
 if(args.maximized){if(hidden){hiddenMaximizedChats.add(view);view.once('show',()=>{hiddenMaximizedChats.delete(view);view.maximize();});}else view.maximize();}
 saveWorkspaceWindows();emit();view.once('ready-to-show',()=>{if(!hidden)view.show();});void view.loadFile(path.join(__dirname,'index.html'),{hash:'workspace='+info.view});
}
export async function workspaceWindowRequest(entry:WorkspaceWindow,method:string,args:any){
 const {info,window,preview}=entry;
 if(!workspaceWindowActions.has(method))throw Error('This action is unavailable in a workspace window.');
 if(method==='state')return workspaceWindowState(entry);
 // The chat's own tools only (OUTPUTS 2026-11-09): snapshot() read every tool row for these checks.
 const own=()=>{const state=snapshot({tools:false});return {...state,tools:toolsForChats(state,new Set([info.chatId]))};};
 if(method==='openJob'&&info.view==='tasks'){if(!chatActivity(own(),info.chatId).agents.some(turn=>turn.id===args?.id))throw Error('This agent belongs to another chat.');return openJob(args.id);}
 if(method==='chatFiles'&&['plan','tasks'].includes(info.view)){
  const activity=chatActivity(own(),info.chatId);
  return turnFilesRequest([...activity.plans.map(row=>row.approval.turnId),...activity.agents.map(turn=>turn.id)],args);
 }
 if(['approve','chatLink','toolResult'].includes(method)&&['plan','tasks'].includes(info.view)){
  const activity=chatActivity(own(),info.chatId);
  if(method==='approve'){if(info.view!=='plan'||!activity.plans.some(row=>row.approval.id===args?.id))throw Error('This plan belongs to another chat.');}
  else if(!activity.plans.some(row=>row.approval.turnId===args?.turnId)&&!activity.agents.some(turn=>turn.id===args?.turnId))throw Error('This link belongs to another chat.');
  return handlers[method](args);
 }
 if(method==='window'){if(args?.action==='close')window.close();else if(args?.action==='minimize')window.minimize();else if(args?.action==='maximize')window.isMaximized()?window.unmaximize():window.maximize();return;}
 if(method==='workspaceWindowOpen'){if(!workspaceViews.includes(args?.view))throw Error('Choose a workspace view.');return openWorkspaceWindow({...info,view:args.view});}
 if(method==='workspaceWindowReturn'){window.close();return;}
 if(method==='workspaceList'||method==='workspaceRead'||method==='workspaceSave'||method==='workspaceChanges'){
  if(method==='workspaceSave'&&info.view!=='files')throw Error('Edit files in the Files window.');
  const result=await handlers[method](args||{});
  if(method==='workspaceRead')info.file=args.file;
  if(method==='workspaceList')info.directory=args?.directory||'';
  if(method==='workspaceChanges'&&args?.file)info.diff={file:args.file,staged:args.staged===true};
  saveWorkspaceWindows();return result;
 }
 if(['terminalList','terminalOpen','terminalRead','terminalWrite','terminalResize','terminalClose','workspaceGit','workspaceGitCancel','reviewDraft','publishPreview','previewState','previewOpen','previewAction','previewLayout','previewBrowser'].includes(method)){
  if(args?.chatId!==info.chatId)throw Error('This action belongs to another chat.');
  if(method.startsWith('terminal')&&info.view!=='terminal')throw Error('Use the Terminal window.');
  if(['reviewDraft','workspaceGit','workspaceGitCancel'].includes(method)&&info.view!=='changes')throw Error('Use the Changes window.');
  if(method.startsWith('preview')){
   if(method==='previewBrowser')return handlers.previewBrowser(args);
   if(method==='previewLayout')return info.view==='preview'?preview.layout(info.chatId,args.bounds):undefined;
   const controller=info.view==='preview'?preview:workspaceWindows.get('preview')?.info.chatId===info.chatId?workspaceWindows.get('preview')!.preview:chatPreviews.get(info.chatId)||previews;
   if(method==='previewState')return controller.state(info.chatId);
   if(method==='previewOpen')return controller.open(info.chatId,{url:args.url,file:args.file,chatFileId:args.chatFileId});
   if(!['back','forward','reload','stop','close'].includes(args.action))throw Error('Invalid preview action.');return controller.action(info.chatId,args.action);
  }
  return handlers[method](args);
 }
 throw Error('This action is unavailable in a workspace window.');
}
export function recordClosingWindow(view:BrowserWindow,save:()=>void){if(!quitting){closingWindows.add(view);save();}}
export function saveChatWindows(){
 if(quitting)return;
 // A chat an app's window shows is saved with that window (saveAppWindows), not as a window of its own.
 store.put('settings',{id:'chat-windows',windows:[...chatWindows].filter(([,view])=>!view.isDestroyed()&&!closingWindows.has(view)&&!appOf(view)).map(([chatId,view])=>({chatId,bounds:view.getNormalBounds(),maximized:view.isMaximized()||hiddenMaximizedChats.has(view)}))});
}
export function removeSavedPane(id:string){const saved=store.all<any>('settings').find(row=>row.id==='pane-layout');if(!saved?.tree)return;const tree=readTree(saved.tree,()=>true);if(tree){const next=removePane(tree,id);if(next)store.put('settings',{...saved,tree:next});}}
export function openChatWindow(chatId:string,saved?:SavedChatWindow,hidden=false){
 const chat=sidebar.root(chatId),existing=chatWindows.get(chatId);if(existing&&!existing.isDestroyed()){existing.show();existing.focus();return;}
 const rectangle=saved?.bounds;
 const valid=rectangle&&['x','y','width','height'].every(key=>typeof rectangle[key as keyof WindowBounds]==='number'&&Number.isInteger(rectangle[key as keyof WindowBounds])&&Math.abs(rectangle[key as keyof WindowBounds])<=2147483647)&&rectangle.width>0&&rectangle.height>0;
 const bounds=visibleWindowBounds(rectangle,(valid?screen.getDisplayMatching(rectangle!):screen.getPrimaryDisplay()).workArea);
 const view=new BrowserWindow({icon:nativeImage.createFromPath(path.join(app.getAppPath(),'assets/icon.png')),...bounds,minWidth:450,minHeight:400,show:false,title:chat.title,backgroundColor:'#141413',frame:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false}});
 chatWindows.set(chatId,view);removeSavedPane('chat:'+chatId);view.webContents.setWindowOpenHandler(()=>({action:'deny'}));view.webContents.on('will-navigate',event=>event.preventDefault());
 previews.close(chatId);chatPreviews.set(chatId,new Previews(view,store,defaultFolder,[data],path.join(root,'runtime/poppler/Library/bin'),data,withOwner,openChatLink));
 const editorOwner=view.webContents.id;let checkingClose=false,discardOnClose=false;
 view.on('close',event=>{if(!quitting&&!discardOnClose&&workspaceDrafts.has(editorOwner)){event.preventDefault();if(!checkingClose){checkingClose=true;void dialog.showMessageBox(view,{type:'question',message:'This file has an unsaved draft.',detail:'Close this window and discard the file draft?',buttons:['Keep editing','Discard and close'],defaultId:0,cancelId:0}).then(result=>{checkingClose=false;if(result.response===1){discardOnClose=true;view.close();}});}}if(!event.defaultPrevented){recordClosingWindow(view,saveChatWindows);chatPreviews.get(chatId)?.closeAll();}});
 view.on('closed',()=>{workspaceDrafts.delete(editorOwner);chatPreviews.delete(chatId);chatWindows.delete(chatId);saveChatWindows();emit();});view.on('move',saveChatWindows);view.on('resize',saveChatWindows);view.on('maximize',saveChatWindows);view.on('unmaximize',saveChatWindows);
 if(saved?.maximized){if(hidden){hiddenMaximizedChats.add(view);view.once('show',()=>{hiddenMaximizedChats.delete(view);view.maximize();});}else view.maximize();}
 saveChatWindows();emit();view.once('ready-to-show',()=>{if(!hidden)view.show();});void view.loadFile(path.join(__dirname,'index.html'),{hash:'chat='+chatId});
}
// An app's own window (Koan 2026-12-29: right-click an app, Open in, New window): a chat's own window with the chat
// list beside it, showing that app's chats alone. The chat it shows is in chatWindows under this window, so every rule
// of a chat's own window holds for it (one editor per chat, its previews, its notices); a click on another chat of the
// list moves the window to that chat.
/** The app whose window this is. */
export function appOf(window:BrowserWindow){for(const [appId,entry] of appWindows)if(entry.window===window)return appId;}
const validBounds=(rectangle:WindowBounds|undefined)=>!!rectangle&&['x','y','width','height'].every(key=>typeof rectangle[key as keyof WindowBounds]==='number'&&Number.isInteger(rectangle[key as keyof WindowBounds])&&Math.abs(rectangle[key as keyof WindowBounds])<=2147483647)&&rectangle.width>0&&rectangle.height>0;
const appChat=(app:SavedApp|undefined,id:unknown):id is string=>typeof id==='string'&&!!app?.chatIds.includes(id)&&store.all<Chat>('chat').some(chat=>chat.id===id&&!chat.parentChatId);
/** What an app's window shows: the shown chat as its own window gets it, the app's chats and their turns for the list
 *  and the app's page, and the tools of the shown chat alone. */
export function appSnapshot(appId:string,state:ReturnType<typeof snapshot>=snapshot({tools:false})):WindowView{
 const entry=appWindows.get(appId)!,app=state.savedApps.find(row=>row.id===appId),own=new Set(app?.chatIds||[]);
 const shown=entry.chatId&&store.find<Chat>('chat',entry.chatId)?chatSnapshot(entry.chatId,state):null,held:Chat[]=shown?.state.chats||[];
 // The app's chats whole; the shown chat's jobs and the other chat of its handover as its own window gets them; every
 // other chat by its name alone, for the page's Link or unlink chats.
 const roots=state.chats.filter(chat=>!chat.parentChatId),listed=roots.filter(chat=>own.has(chat.id)),ids=new Set(listed.map(chat=>chat.id));
 const beside=held.filter(chat=>!ids.has(chat.id)),known=new Set([...ids,...beside.map(chat=>chat.id)]);
 const others=roots.filter(chat=>!known.has(chat.id)).map(chat=>({...chat,draft:'',attachments:undefined}));
 // Turns of the app's chats and of their jobs (the list's marks, the page's counts) and of the shown chat.
 const family=new Set(beside.map(chat=>chat.id));for(const chat of store.all<Chat>('chat'))if(own.has(chat.parentChatId||chat.id))family.add(chat.id);
 const turns=state.turns.filter(turn=>family.has(turn.chatId));
 return {state:{...state,appWindow:{appId,chatId:shown?entry.chatId:null},
  savedApps:state.savedApps.map(row=>row.id===appId?row:{id:row.id,name:row.name,icon:row.icon,chatIds:row.chatIds,groupId:row.groupId}),
  chats:[...listed,...beside,...others],projects:state.projects.filter(project=>[...listed,...beside].some(chat=>chat.projectId===project.id)),turns,
  approvals:state.approvals.filter(approval=>family.has(approval.chatId)),background:shown?.state.background||[],
  goals:state.goals.filter(goal=>own.has(goal.id)||goal.id===entry.chatId),sideAnswers:shown?.state.sideAnswers||[],workReview:[]},toolTurnIds:shown?.toolTurnIds||new Set()};
}
export function saveAppWindows(){
 if(quitting)return;
 store.put('settings',{id:'app-windows',windows:[...appWindows].filter(([,entry])=>!entry.window.isDestroyed()&&!closingWindows.has(entry.window)).map(([appId,entry])=>({appId,chatId:entry.chatId,bounds:entry.window.getNormalBounds(),maximized:entry.window.isMaximized()||hiddenMaximizedChats.has(entry.window)}))});
}
/** Shows one of the app's chats in its window, or none: the window then shows the app's page. */
export function showAppChat(appId:string,chatId:string|null){
 const entry=appWindows.get(appId)!;if(entry.chatId===chatId)return;
 if(entry.chatId){chatPreviews.get(entry.chatId)?.closeAll();chatPreviews.delete(entry.chatId);if(chatWindows.get(entry.chatId)===entry.window)chatWindows.delete(entry.chatId);}
 entry.chatId=chatId;
 if(chatId){chatWindows.set(chatId,entry.window);removeSavedPane('chat:'+chatId);previews.close(chatId);chatPreviews.set(chatId,new Previews(entry.window,store,defaultFolder,[data],path.join(root,'runtime/poppler/Library/bin'),data,withOwner,openChatLink));}
 saveAppWindows();emit();
}
/** Takes a chat out of the window that holds it: a chat's own window closes; an app's window stays and shows its page. */
export function closeChatWindow(chatId:string){
 const view=chatWindows.get(chatId);if(!view||view.isDestroyed())return;
 const appId=appOf(view);if(!appId){view.close();return;}
 if(workspaceDrafts.has(view.webContents.id))throw Error("Save or discard the file draft in the app's window first.");
 showAppChat(appId,null);
}
// Before every refresh: an app's window follows its app. A removed app's window closes; a shown chat that was deleted or
// unlinked from the app leaves the window.
export function settleAppWindows(){
 for(const [appId,entry] of appWindows){
  if(entry.window.isDestroyed()||closingWindows.has(entry.window))continue;
  const app=store.find<SavedApp>('saved-app',appId);
  if(!app){entry.window.close();continue;}
  if(entry.chatId&&!appChat(app,entry.chatId))showAppChat(appId,null);
 }
}
export function openAppWindow(appId:string,saved?:SavedAppWindow,hidden=false){
 const row=store.get<SavedApp>('saved-app',appId),existing=appWindows.get(appId);
 if(existing&&!existing.window.isDestroyed()){if(existing.window.isMinimized())existing.window.restore();existing.window.show();existing.window.focus();return;}
 // 1074 wide: a chat's own window (780) and the list beside it at its own width (294), so the chat is as wide as there.
 const rectangle=validBounds(saved?.bounds)?saved!.bounds!:undefined,area=(rectangle?screen.getDisplayMatching(rectangle):screen.getPrimaryDisplay()).workArea;
 const bounds=visibleWindowBounds(rectangle||{width:Math.min(1074,area.width),height:850},area);
 const view=new BrowserWindow({icon:nativeImage.createFromPath(path.join(app.getAppPath(),'assets/icon.png')),...bounds,minWidth:660,minHeight:400,show:false,title:row.name,backgroundColor:'#141413',frame:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false}});
 const entry:{window:BrowserWindow;chatId:string|null}={window:view,chatId:null};appWindows.set(appId,entry);
 view.webContents.setWindowOpenHandler(()=>({action:'deny'}));view.webContents.on('will-navigate',event=>event.preventDefault());
 // The chat it opens on: the one it showed last, else the app's latest. A chat open in another window stays there, and
 // one the main window is showing stays there too until it is picked from the list.
 const free=(id:string)=>!chatWindows.has(id),chats=store.all<Chat>('chat'),turns=store.all<Turn>('turn');
 const first=appChat(row,saved?.chatId)&&free(saved!.chatId!)?saved!.chatId!:saved?null:latestChat(row.chatIds.filter(id=>free(id)&&id!==voiceMainChat&&!mainVisibleChats.has(id)),chats,turns)?.id||null;
 if(first){entry.chatId=first;chatWindows.set(first,view);removeSavedPane('chat:'+first);previews.close(first);chatPreviews.set(first,new Previews(view,store,defaultFolder,[data],path.join(root,'runtime/poppler/Library/bin'),data,withOwner,openChatLink));}
 const editorOwner=view.webContents.id;let checkingClose=false,discardOnClose=false;
 view.on('close',event=>{if(!quitting&&!discardOnClose&&workspaceDrafts.has(editorOwner)){event.preventDefault();if(!checkingClose){checkingClose=true;void dialog.showMessageBox(view,{type:'question',message:'This file has an unsaved draft.',detail:'Close this window and discard the file draft?',buttons:['Keep editing','Discard and close'],defaultId:0,cancelId:0}).then(result=>{checkingClose=false;if(result.response===1){discardOnClose=true;view.close();}});}}if(!event.defaultPrevented){recordClosingWindow(view,saveAppWindows);if(entry.chatId)chatPreviews.get(entry.chatId)?.closeAll();}});
 view.on('closed',()=>{workspaceDrafts.delete(editorOwner);if(entry.chatId){chatPreviews.delete(entry.chatId);if(chatWindows.get(entry.chatId)===view)chatWindows.delete(entry.chatId);}if(appWindows.get(appId)===entry)appWindows.delete(appId);saveAppWindows();emit();});
 view.on('move',saveAppWindows);view.on('resize',saveAppWindows);view.on('maximize',saveAppWindows);view.on('unmaximize',saveAppWindows);
 if(saved?.maximized){if(hidden){hiddenMaximizedChats.add(view);view.once('show',()=>{hiddenMaximizedChats.delete(view);view.maximize();});}else view.maximize();}
 saveAppWindows();emit();view.once('ready-to-show',()=>{if(!hidden)view.show();});void view.loadFile(path.join(__dirname,'index.html'),{hash:'app='+appId});
}
/** What an app's window asks for itself: its list and its app's page. `done:false`: the action is the shown chat's. */
export async function appWindowRequest(appId:string,method:string,args:any,sender:number):Promise<{done:boolean;value?:any}>{
 if(!appWindowActions.has(method))return {done:false};
 const entry=appWindows.get(appId)!,view=entry.window,app=store.get<SavedApp>('saved-app',appId),done=(value?:any)=>({done:true,value});
 const leave=(why:string)=>{if(entry.chatId&&workspaceDrafts.has(sender))throw Error('Save or discard the file draft before '+why+'.');};
 if(method==='state')return done(args?.window?windowState(view,appSnapshot(appId),typeof args.rev==='number'?args.rev:undefined,false):wholeWindowState(appSnapshot(appId)));
 if(method==='window'){if(args?.action==='close')view.close();else if(args?.action==='minimize')view.minimize();else if(args?.action==='maximize')view.isMaximized()?view.unmaximize():view.maximize();return done();}
 if(method==='appWindowChat'){
  if(args?.chatId===null||args?.chatId===undefined){leave("opening the app's page");showAppChat(appId,null);return done();}
  if(!appChat(app,args.chatId))throw Error("This chat is not one of this app's.");
  if(entry.chatId===args.chatId)return done();
  // A chat open in another window stays that window's: it comes forward.
  const other=chatWindows.get(args.chatId);if(other&&!other.isDestroyed()){if(other.isMinimized())other.restore();other.show();other.focus();return done({elsewhere:true});}
  leave('opening another chat');showAppChat(appId,args.chatId);return done();
 }
 if(['sidebarChat','exportChat'].includes(method)){if(!appChat(app,args?.chatId))throw Error("This chat is not one of this app's.");}
 // New window for a chat of the list: the chat this window shows leaves it first.
 else if(method==='openChatWindow'){if(!appChat(app,args?.chatId))throw Error("This chat is not one of this app's.");if(entry.chatId===args.chatId){leave('moving this chat to its own window');showAppChat(appId,null);}openChatWindow(args.chatId);return done();}
 // Linking: a chat of this app to any app (the list's App menu), or any chat to this app (the page's Link or unlink chats).
 else if(method==='savedAppLink'){if(args?.id!==appId&&!appChat(app,args?.chatId))throw Error('This link belongs to another app.');}
 else if(['sidebarGroup','sidebarSettings','workspaceExplorer'].includes(method)){}
 // A new chat made here is this app's.
 else if(method==='addProject')return done(await handlers.addProject({groupId:args?.groupId,appId}));
 else if(['savedAppSave','savedAppRepositories','savedAppMap','savedAppSummarize','savedAppSummaryStop','savedAppWatchSave','savedAppWatchSuggest','savedAppWatchRun','savedAppWatchStop','savedAppWatchSeen'].includes(method)){if(args?.id!==appId)throw Error('This action belongs to another app.');}
 else if(['savedAppTodo','savedAppIdeasStart','savedAppIdeasTodo'].includes(method)){if(args?.app!==appId)throw Error('This action belongs to another app.');}
 else if(method==='savedAppTodoStart'){if(store.get<AppTodo>('app-todo',args?.id).appId!==appId)throw Error('This to-do belongs to another app.');}
 else if(['savedAppIdea','savedAppIdeaOpen'].includes(method)){if(store.get<AppIdea>('app-idea',args?.id).appId!==appId)throw Error('This update belongs to another app.');}
 else throw Error("This action is unavailable in an app's window.");
 return done(await handlers[method](args));
}
// What a model job's window shows, the same way: the job's turns and the group message it answers; tools of its own turns.
export function jobSnapshot(chatId:string,state:ReturnType<typeof snapshot>=snapshot({tools:false})):WindowView{
  const chat=store.get<Chat>('chat',chatId),turns=state.turns.filter(t=>t.chatId===chatId),ids=new Set(turns.map(t=>t.id));
  return {state:{...state,sidebar:undefined,goals:[],background:state.background.filter(row=>row.chatId===chatId),workReview:[],chats:[{...chat,pool:store.get<Chat>('chat',chat.parentChatId!).pool}],projects:state.projects.filter(p=>p.id===chat.projectId),turns:[...turns,store.get<Turn>('turn',chat.groupTurnId!)],approvals:state.approvals.filter(a=>a.chatId===chatId)},toolTurnIds:ids};
}
export function agentSnapshot(id:string,state:ReturnType<typeof snapshot>=snapshot({tools:false})){
 const turn=store.get<Turn>('turn',id),chat=store.get<Chat>('chat',turn.chatId);if(turn.automatic?.kind!=='agent')throw Error('This is not a native agent.');
 // The agent's window also gets the call that started it, which holds its brief. An agent started before the app
 // kept that call's id gets the starting reply's agent calls, and agentBrief picks its own by description.
 const own=turn.automatic.toolId&&turn.automatic.originTurnId+':'+turn.automatic.toolId;
 const launch=store.where<ToolCall>('tool','turnId',turn.automatic.originTurnId).filter(tool=>own?tool.id===own:/^(agent|task)$/i.test(tool.name||''));
 return {...state,savedApps:[],sidebar:undefined,goals:[],jobChats:[],workReview:[],chats:[chat],projects:state.projects.filter(project=>project.id===chat.projectId),turns:[turn],tools:[...store.where<ToolCall>('tool','turnId',id),...launch],approvals:state.approvals.filter(approval=>approval.turnId===id),background:state.background.filter(row=>row.chatId===chat.id&&row.engine==='claude'&&row.processId===turn.automatic!.taskId&&row.generation===turn.automatic!.runtimeId)};
}
export function turnFilesRequest(turnIds:string[],args:any){
 const allowed=new Set(turnIds),rows=chatFiles(store,args?.chatId).filter(row=>row.turnId&&allowed.has(row.turnId));
 if(!args?.action||args.action==='list')return rows.map(({blob,...row})=>row);
 const row=findChatFile(store,args?.chatId,args?.id);if(!rows.some(file=>file.id===row.id))throw Error('This file belongs to another task.');
 return handlers.chatFiles(args);
}
export function agentWindowRequest(id:string,method:string,args:any){
 if(!agentWindowActions.has(method))throw Error('This action is unavailable in an agent window.');
 const state=agentSnapshot(id),view=jobWindows.get('agent:'+id)!;
 if(method==='state')return state;
 if(method==='chatFiles')return turnFilesRequest([id],args);
 if(method==='window'){if(args?.action==='close')view.close();else if(args?.action==='minimize')view.minimize();else if(args?.action==='maximize')view.isMaximized()?view.unmaximize():view.maximize();return;}
 if(['approve','answer'].includes(method)){if(!state.approvals.some(row=>row.id===args?.id))throw Error('This approval belongs to another agent.');}
 else if(['chatLink','toolResult','openParent','pageOpen'].includes(method)){if(args?.turnId!==id)throw Error('This action belongs to another agent.');}
 else if(method==='backgroundStop'){if(!state.background.some(row=>row.id===args?.id))throw Error('This task belongs to another agent.');}
 else throw Error('This action is unavailable in an agent window.');
 return handlers[method](args);
}
export function modelWindowHash(key:string){return key.startsWith('agent:')?'agent='+key.slice(6):'job='+key;}
export function saveJobWindows(){if(!quitting)store.put('settings',{id:'job-windows',windows:[...jobWindows].filter(([,view])=>!view.isDestroyed()&&!closingWindows.has(view)).map(([chatId,view])=>({turnId:chatId.startsWith('agent:')?chatId.slice(6):store.all<Turn>('turn').findLast(turn=>turn.chatId===chatId)?.id,bounds:view.getNormalBounds(),maximized:view.isMaximized()||hiddenMaximizedChats.has(view)}))});}
export function openJob(id:string,saved?:SavedJobWindow,hidden=false){
  const turn=store.get<Turn>('turn',id),chat=store.get<Chat>('chat',turn.chatId);
  const agent=turn.automatic?.kind==='agent',key=agent?'agent:'+turn.id:chat.id;
  if(!agent&&(!turn.parentTurnId||!chat.parentChatId))throw Error('This is not a parallel job.');
  const existing=jobWindows.get(key);if(existing&&!existing.isDestroyed()){existing.show();existing.focus();return;}
  const rectangle=saved?.bounds;
  const valid=rectangle&&['x','y','width','height'].every(key=>typeof rectangle[key as keyof WindowBounds]==='number'&&Number.isInteger(rectangle[key as keyof WindowBounds])&&Math.abs(rectangle[key as keyof WindowBounds])<=2147483647)&&rectangle.width>0&&rectangle.height>0;
  const bounds=visibleWindowBounds(rectangle||{width:540,height:640},(valid?screen.getDisplayMatching(rectangle!):screen.getPrimaryDisplay()).workArea);
  const window=new BrowserWindow({icon:nativeImage.createFromPath(path.join(app.getAppPath(),'assets/icon.png')),...bounds,minWidth:450,minHeight:400,show:false,title:modelLabel(turn.model,claude.models),backgroundColor:'#141413',frame:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false}});
  jobWindows.set(key,window);removeSavedPane(agent?key:'job:'+chat.id);
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',event=>event.preventDefault());
  window.on('close',()=>recordClosingWindow(window,saveJobWindows));
  window.on('closed',()=>{jobWindows.delete(key);saveJobWindows();emit();});
  window.on('move',saveJobWindows);window.on('resize',saveJobWindows);window.on('maximize',saveJobWindows);window.on('unmaximize',saveJobWindows);
  if(saved?.maximized){if(hidden){hiddenMaximizedChats.add(window);window.once('show',()=>{hiddenMaximizedChats.delete(window);window.maximize();});}else window.maximize();}
  saveJobWindows();emit();window.once('ready-to-show',()=>{if(!hidden)window.showInactive();});
  void window.loadFile(path.join(__dirname,'index.html'),{hash:modelWindowHash(key)});
}
