// The guard for main/window-actions.ts (2026-12-28). A chat's own window shows the chat the main window shows, so an
// action the chat view sends has to be allowed there, or be named as staying with the main window. Handover worked in
// the main window and was refused in a chat's own window because nothing checked this.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {agentWindowActions,appWindow,appWindowActions,appWindowNot,chatWindow,chatWindowActions,everyWindow,everyWindowPrefixes,jobWindowActions,mainWindowOnly,sentByOtherWindows,workspaceWindowActions} from '../app/main/window-actions';

const app=path.resolve(import.meta.dirname,'../app'),read=(file:string)=>fs.readFileSync(path.join(app,file),'utf8');
const quoted=(text:string)=>new Set([...text.matchAll(/'([A-Za-z][A-Za-z0-9]*)'/g)].map(match=>match[1]));
const between=(text:string,start:string,end:string)=>{const from=text.indexOf(start),to=text.indexOf(end,from+start.length);assert.ok(from>=0&&to>from,'markers not found: '+start+' … '+end);return text.slice(from,to);};

// Every action the app answers: the methods of the handler objects, and the two appRequest answers itself.
const handlerFiles=fs.readdirSync(path.join(app,'main/handlers')).map(file=>'main/handlers/'+file);
const handlerNames=new Set(['voiceOpen','voiceFocus']);
for(const file of [...handlerFiles,'main.ts']){
 const text=read(file),start=text.search(/export const \w+:Record<string,\(args:any\)=>any>=\{/);assert.ok(start>=0,file+' has no handler object');
 for(const match of text.slice(start).matchAll(/^  (?:async )?([A-Za-z][A-Za-z0-9]*)\s*[(:]/gm))handlerNames.add(match[1]);
}
// The voice window and the wake-word window are answered by their own routes (voiceRequest, wakeRequest).
for(const name of quoted(between(read('main.ts'),'export const voiceMethods=new Set(','])')))handlerNames.add(name);
for(const name of quoted(between(read('main.ts'),'async function wakeRequest(','\n}')))if(name.startsWith('wake'))handlerNames.add(name);
// The preload lets a window send only the actions it lists.
const preload=read('preload.ts'),preloadNames=quoted(between(preload,'const methods=','contextBridge.exposeInMainWorld'));
for(const name of quoted(between(preload,'invoke(method:string','return Promise.reject')))if(name!=='app')preloadNames.add(name);
const everywhere=(name:string)=>everyWindow.includes(name)||everyWindowPrefixes.some(prefix=>name.startsWith(prefix));

test('every listed window action, and every action the preload lets through, has a handler',()=>{
 assert.ok(handlerNames.size>200,'the handler objects were not read');assert.ok(preloadNames.size>200,'the preload list was not read');
 const lists:Record<string,Iterable<string>>={everyWindow,'chat window':chatWindowActions,'job window':jobWindowActions,'agent window':agentWindowActions,'workspace window':workspaceWindowActions,'app window':appWindowActions,'app window leaves':Object.keys(appWindowNot),'main window only':Object.keys(mainWindowOnly),'other windows':Object.keys(sentByOtherWindows),preload:preloadNames};
 for(const [list,names] of Object.entries(lists))for(const name of names)assert.ok(handlerNames.has(name),list+' names "'+name+'", which the app has no handler for');
 for(const name of [...chatWindowActions,...jobWindowActions,...agentWindowActions,...workspaceWindowActions,...appWindowActions,...everyWindow])assert.ok(preloadNames.has(name),'"'+name+'" is allowed in a window but the preload refuses it');
});

test("each window action with its own check has that check written where the window's requests are answered",()=>{
 const main=read('main.ts'),windows=read('main/windows.ts');
 const chatRules=quoted(between(main,'if(chatView){','if(job){')),jobRules=quoted(between(main,'if(job){',"if(method.startsWith('dictation'))return dictate();"));
 for(const name of chatWindow.checked)assert.ok(chatRules.has(name),'chat window: "'+name+'" is listed as checked and has no rule in appRequest');
 for(const name of jobWindowActions)assert.ok(jobRules.has(name),'job window: "'+name+'" has no rule in appRequest');
 const agentRules=quoted(between(windows,'export function agentWindowRequest','export function modelWindowHash')),workspaceRules=quoted(between(windows,'export async function workspaceWindowRequest','export function recordClosingWindow'));
 for(const name of agentWindowActions)assert.ok(agentRules.has(name),'agent window: "'+name+'" has no rule in agentWindowRequest');
 for(const name of workspaceWindowActions)assert.ok(workspaceRules.has(name),'workspace window: "'+name+'" has no rule in workspaceWindowRequest');
 const twice=chatWindow.ownChat.filter(name=>chatWindow.free.includes(name)||chatWindow.checked.includes(name)).concat(chatWindow.free.filter(name=>chatWindow.checked.includes(name)));
 assert.deepEqual(twice,[],'a chat-window action is on two lists');
});

// Files of the window's interface that are no part of a chat's view: Settings pages, the sidebar and apps, setup,
// updates, and the windows that are not chats. Every other .tsx file counts as the chat view, a new one included.
const elsewhere=['api-settings.tsx','app-overview.tsx','app-summary-panel.tsx','app-watch-panel.tsx','app-window.tsx','image-settings.tsx','listening-ui.tsx','mcp-settings.tsx','memory-settings.tsx','picker-settings.tsx','plugins-settings.tsx','repo-map-panel.tsx','room-window.tsx','room-words.tsx','saved-apps-panel.tsx','settings-pages.tsx','sidebar-overlays.tsx','sidebar-panel.tsx','subscriptions-settings.tsx','update-window.tsx','vertex-settings.tsx','voice-window.tsx','voices-window.tsx','wake-window.tsx','welcome-art.tsx','wizard.tsx','workspace-window.tsx','worktree-dialog.tsx'];

test("every action the chat view sends is allowed in a chat's own window, or named as the main window's",()=>{
 const files=fs.readdirSync(app).filter(file=>file.endsWith('.tsx'));
 for(const file of elsewhere)assert.ok(files.includes(file),file+' is listed as outside the chat view and does not exist');
 const refused:string[]=[];
 for(const file of files.filter(file=>!elsewhere.includes(file))){
  // ui.tsx: the pieces every chat view shares and the chat window itself (SideJob) come before the Settings pieces and
  // the main window (App), which follow ProjectSettings.
  const text=file==='ui.tsx'?between(read(file),'function QuestionReview(','function ProjectSettings('):read(file);
  for(const name of quoted(text))if(handlerNames.has(name)&&preloadNames.has(name)&&!chatWindowActions.has(name)&&!everywhere(name)&&!(name in mainWindowOnly)&&!(name in sentByOtherWindows))refused.push(file+': '+name);
 }
 for(const name of Object.keys(sentByOtherWindows))assert.ok(jobWindowActions.has(name)||agentWindowActions.has(name),'"'+name+'" is named as another window\'s action and neither a job nor an agent window allows it');
 assert.deepEqual(refused,[],"the chat view sends actions a chat's own window refuses. Add each to a chat-window list in app/main/window-actions.ts with its check in appRequest, or to mainWindowOnly with the reason");
 for(const name of Object.keys(mainWindowOnly))assert.ok(!chatWindowActions.has(name),'"'+name+'" is both allowed in a chat window and named as the main window\'s');
});

// An app's own window (2026-12-29): the chat list of one app, the app's page and the chat it shows.
test("an app's window answers each of its own actions, and its list and page send only what it allows",()=>{
 const rules=quoted(between(read('main/windows.ts'),'export async function appWindowRequest','export function jobSnapshot'));
 for(const name of appWindowActions)assert.ok(rules.has(name),'app window: "'+name+'" has no rule in appWindowRequest');
 const lists=Object.values(appWindow).flat();assert.equal(lists.length,appWindowActions.size,'an app-window action is on two lists');
 // What the window itself draws: its head, the chat list and the app's page. The chat beside them is the chat view,
 // checked above against a chat's own window.
 const refused:string[]=[];
 for(const file of ['app-window.tsx','sidebar-panel.tsx','app-overview.tsx','app-summary-panel.tsx','app-watch-panel.tsx','repo-map-panel.tsx'])for(const name of quoted(read(file)))if(handlerNames.has(name)&&preloadNames.has(name)&&!appWindowActions.has(name)&&!chatWindowActions.has(name)&&!everywhere(name)&&!(name in appWindowNot))refused.push(file+': '+name);
 assert.deepEqual(refused,[],"the app window's list or page sends actions an app's window refuses. Add each to an app-window list in app/main/window-actions.ts with its check in appWindowRequest, or to appWindowNot with the reason");
 for(const name of Object.keys(appWindowNot))assert.ok(!appWindowActions.has(name),'"'+name+'" is both allowed in an app window and named as left to the main window');
});

test('the workspace window sends only what a workspace window may',()=>{
 for(const name of quoted(read('workspace-window.tsx')))if(handlerNames.has(name)&&preloadNames.has(name))assert.ok(workspaceWindowActions.has(name)||everywhere(name),'workspace-window.tsx sends "'+name+'", which a workspace window refuses');
});
