// A chat in its own window does what the chat does in the main window (2026-12-28): its window carries its name,
// Manage plugins and the picker chip reach Settings and leave the window open, a chat no model can answer says so,
// an archived chat offers Restore, a waiting message shows why it waits, and the window is sent only what changed.
import {_electron as electron} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {Backend,PYTHON} from '../app/backend';
import {mainWindow,wakeWindows} from './fixtures/poll-state';
const root=process.cwd(),working=await fs.mkdtemp(path.join(root,'work','window-parity-workspace-'));
const data=await fs.mkdtemp(path.join(root,'work/window-parity-')),namespace='Trismegistus/Test/'+path.basename(data),host=new Backend(root,data,namespace,()=>{});
await host.host('initialize');await host.host('save_key',{key:'synthetic-deepseek-regression-credential'});
const fake=spawn(PYTHON,['tests/fake_provider.py'],{windowsHide:true,stdio:'pipe'}),lines=createInterface({input:fake.stdout});const [line]=await once(lines,'line');
const app=await electron.launch({executablePath:process.env.TRISMEGISTUS_EXE,args:process.env.TRISMEGISTUS_EXE?['--hidden']:[root,'--hidden'],env:{...process.env,TRISMEGISTUS_TEST_DATA:data,TRISMEGISTUS_TEST_PROVIDER_URL:JSON.parse(line).url}});
await app.evaluate(({BrowserWindow})=>{BrowserWindow.prototype.show=function(){};BrowserWindow.prototype.focus=function(){};});
try{
 const main=await mainWindow(app);await wakeWindows(app);main.setDefaultTimeout(15000);
 const invoke=(page:any,method:string,args:any={})=>page.evaluate(({method,args}:any)=>window.desktop.invoke(method,args),{method,args});
 const call=(method:string,args:any={})=>invoke(main,method,args);
 const wait=async(check:(s:any)=>boolean)=>{for(let n=0;n<900;n++){const s=await call('state');if(check(s))return s;await main.waitForTimeout(100);}throw Error('Timed out');};
 const until=async(check:()=>Promise<boolean>,what:string)=>{for(let n=0;n<150;n++){if(await check())return;await main.waitForTimeout(100);}throw Error('Timed out: '+what);};
 const closeSettings=async()=>{await main.getByLabel('Close settings',{exact:true}).click();};
 await wait(s=>s.backend==='ready');if(await main.getByLabel('Close settings',{exact:true}).count())await closeSettings();
 await call('workingFolder',{folder:working});
 const chatId=await call('newChat'),other=await call('newChat');await main.locator('[data-chat-id="'+chatId+'"] .chat-link').click();await call('modelSelection',{chatId,selected:true});
 const opening=app.waitForEvent('window');await call('openChatWindow',{chatId});const side=await opening;side.setDefaultTimeout(15000);await side.waitForLoadState();
 const box=side.getByLabel('Message',{exact:true});await box.waitFor();await side.waitForFunction(()=>!document.querySelector<HTMLTextAreaElement>('[aria-label="Message"]')?.disabled);
 const chatOf=(s:any)=>s.chats.find((c:any)=>c.id===chatId);

 // The window's name in the taskbar: the chat's title, and it follows a rename.
 const windowTitle=()=>app.evaluate(({BrowserWindow},id)=>BrowserWindow.getAllWindows().find(view=>view.webContents.getURL().endsWith('#chat='+id))?.getTitle(),chatId);
 const first=chatOf(await call('state')).title;assert.ok(first);await until(async()=>await windowTitle()===first,'the window takes the chat title');
 await call('sidebarChat',{action:'rename',chatId,name:'Parity window'});await until(async()=>await windowTitle()==='Parity window','the window title follows a rename');
 assert.equal(await main.title(),'Ghidorah');

 // Manage plugins: the main window opens Plugins, and the chat stays in its window.
 await box.fill('/');await side.getByRole('button',{name:'Manage plugins',exact:true}).click();
 await main.getByRole('region',{name:'Plugins',exact:true}).waitFor();await closeSettings();assert.equal((await call('state')).chatWindows.includes(chatId),true);assert.equal(await side.isClosed(),false);
 await box.fill('');

 // The picker chip: with no picker connected it opens Connections in the main window.
 await side.locator('.jev.model-pill').click();await main.getByRole('heading',{name:'Connections',exact:true}).waitFor();await closeSettings();

 // No model in the chat can answer: the window says so, as the main window does, and its button opens Connections.
 await invoke(side,'modelSelection',{chatId,selected:false});await invoke(side,'removeModel',{chatId,model:'deepseek-flash'});
 await wait(s=>chatOf(s)?.pool.length===0&&!chatOf(s)?.standing);
 await box.fill('Who answers this?');const prompt=side.locator('.model-prompt');await prompt.waitFor();assert.match(await prompt.innerText(),/No model in this chat can answer now/);
 await prompt.getByRole('button',{name:'Open Connections',exact:true}).click();await main.getByRole('heading',{name:'Connections',exact:true}).waitFor();await closeSettings();
 await invoke(side,'addModel',{chatId,model:'deepseek-flash',enabled:true});await invoke(side,'modelSelection',{chatId,selected:true});await wait(s=>chatOf(s)?.pool.includes('deepseek-flash'));
 await until(async()=>await prompt.count()===0,'the prompt leaves once a model can answer');await box.fill('');

 // What the window is sent. A change in another chat sends it nothing; its own reply comes as changes, not as the whole chat again.
 await app.evaluate(({BrowserWindow},id)=>{const view=BrowserWindow.getAllWindows().find(view=>view.webContents.getURL().endsWith('#chat='+id))!,send=view.webContents.send.bind(view.webContents),sent:string[]=(globalThis as any).paritySent=[];view.webContents.send=(channel:string,...args:any[])=>{if(channel==='state')sent.push(args[0]?.delta?'delta':'whole');return send(channel,...args);};},chatId);
 const sent=()=>app.evaluate(()=>((globalThis as any).paritySent as string[]).slice());
 await main.waitForTimeout(500);const quiet=(await sent()).length;
 await call('draft',{chatId:other,text:'typing in another chat'});await wait(s=>s.chats.find((c:any)=>c.id===other)?.draft==='typing in another chat');await main.waitForTimeout(400);
 assert.equal((await sent()).length,quiet,'typing in another chat sent this window a state');
 await box.fill('Remember copperfinch.');await box.press('Enter');await wait(s=>s.turns.some((t:any)=>t.chatId===chatId&&t.status==='completed'));
 await until(async()=>/copperfinch/.test(await side.locator('.messages').innerText()),'the reply shows in the window');
 const after=await sent();assert.ok(after.includes('delta'),'the window got no changes');assert.equal(after.includes('whole'),false,'the window was sent its whole chat again: '+after.join(','));

 // An archived chat: the window offers Restore, and no other sidebar action.
 await call('sidebarChat',{action:'archive',chatId,archived:true});await wait(s=>chatOf(s)?.archived===true);
 const archived=side.locator('.workspace-notice').filter({hasText:'Archived chat'});await archived.waitFor();assert.equal(await box.isDisabled(),true);
 await assert.rejects(()=>invoke(side,'sidebarChat',{action:'delete',chatId}),/main chat/);await assert.rejects(()=>invoke(side,'sidebarChat',{action:'archive',chatId:other,archived:false}),/main chat/);
 await archived.getByRole('button',{name:'Restore',exact:true}).click();await wait(s=>!chatOf(s)?.archived);await until(async()=>await archived.count()===0,'the archived bar leaves');
 await side.waitForFunction(()=>!document.querySelector<HTMLTextAreaElement>('[aria-label="Message"]')?.disabled);

 // Refused as before: what belongs to the main window.
 await assert.rejects(()=>invoke(side,'workspaceWindowOpen',{view:'files',chatId}),/main chat/);await assert.rejects(()=>invoke(side,'newChat'),/main chat/);

 // A message sent while a reply runs waits in the window with its reason and its remove button. Last in this test:
 // the backend keeps a removed message it already holds, so the chat stays busy for a while after it (seen 12-28).
 await box.fill('SLOW_FIXTURE');await box.press('Enter');await wait(s=>s.turns.some((t:any)=>t.chatId===chatId&&t.status==='running'));
 await box.fill('Second message');await box.press('Enter');const waiting=side.locator('.waiting-row');await waiting.waitFor();assert.match(await waiting.innerText(),/Waits its turn/);
 await waiting.getByLabel('Cancel queued message',{exact:true}).focus();await side.keyboard.press('Enter');await wait(s=>!s.turns.some((t:any)=>t.chatId===chatId&&t.prompt==='Second message'));await until(async()=>await waiting.count()===0,'the waiting message is removed');
 await invoke(side,'stop',{chatId});await wait(s=>!s.turns.some((t:any)=>t.chatId===chatId&&['running','waiting','dispatching','stopping','queued'].includes(t.status)));
 console.log('PASS chat window parity: name, plugins, picker chip, no-model prompt, changes only, waiting message, archived restore; '+data);
}catch(error){console.error('Profile: '+data,error);
 try{const page=await mainWindow(app),s:any=await page.evaluate(()=>window.desktop.invoke('state'));console.error('Turns: '+JSON.stringify(s.turns.map((t:any)=>({chat:t.chatId.slice(0,4),prompt:t.prompt,status:t.status,delivery:t.delivery,activity:t.activity,hold:t.hold,text:(t.text||'').length})))+' background: '+JSON.stringify((s.background||[]).map((b:any)=>b.status)));}catch{}
 throw error;
}finally{await app.evaluate(({app})=>app.quit()).catch(()=>{});await app.close().catch(()=>{});fake.stdin.end('\n');lines.close();await host.host('delete_key');}
