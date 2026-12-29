// An app's own window (2026-12-29): right-click an app's tile, Open in, New window. A chat's own window with the chat
// list beside it showing that app's chats alone, the app at its head. Every name here is made up.
import {_electron as electron} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {Backend,PYTHON} from '../app/backend';
import {mainWindow,wakeWindows} from './fixtures/poll-state';

const root=process.cwd(),data=await fs.mkdtemp(path.join(root,'work/app-window-')),working=await fs.mkdtemp(path.join(root,'work','app-window-workspace-')),appFolder=await fs.mkdtemp(path.join(os.tmpdir(),'frame-studio-'));
const namespace='Trismegistus/Test/'+path.basename(data),host=new Backend(root,data,namespace,()=>{});
await host.host('initialize');await host.host('save_key',{key:'synthetic-deepseek-regression-credential'});
const fake=spawn(PYTHON,['tests/fake_provider.py'],{windowsHide:true,stdio:'pipe'}),lines=createInterface({input:fake.stdout});const [line]=await once(lines,'line');
const launch=async()=>{const app=await electron.launch({executablePath:process.env.TRISMEGISTUS_EXE,args:process.env.TRISMEGISTUS_EXE?['--hidden']:[root,'--hidden'],env:{...process.env,TRISMEGISTUS_TEST_DATA:data,TRISMEGISTUS_TEST_PROVIDER_URL:JSON.parse(line).url}});await app.evaluate(({BrowserWindow})=>{BrowserWindow.prototype.show=function(){};BrowserWindow.prototype.showInactive=function(){};BrowserWindow.prototype.focus=function(){};});return app;};
let app=await launch();
const errors:string[]=[];
try{
 let main=await mainWindow(app);await wakeWindows(app);main.setDefaultTimeout(15000);main.on('pageerror',error=>errors.push('main: '+error.message));
 const invoke=(page:any,method:string,args:any={})=>page.evaluate(({method,args}:any)=>window.desktop.invoke(method,args),{method,args});
 const call=(method:string,args:any={})=>invoke(main,method,args);
 const wait=async(check:(s:any)=>boolean,page:any=main)=>{for(let n=0;n<900;n++){const s=await invoke(page,'state');if(check(s))return s;await main.waitForTimeout(100);}throw Error('Timed out');};
 const appPage=()=>app.windows().find(view=>view.url().includes('#app='));
 const picture=async(page:any,name:string)=>fs.writeFile(path.join(data,name),Buffer.from(await app.evaluate(async({BrowserWindow},url)=>{const view=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL()===url)!;/* A hidden window draws late: the first capture wakes it, the second is the frame of now. */await view.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});await new Promise(resolve=>setTimeout(resolve,400));return Array.from((await view.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());},page.url())));
 await wait(s=>s.backend==='ready');await call('wizardFinish');if(await main.getByLabel('Close settings',{exact:true}).count())await main.getByLabel('Close settings',{exact:true}).click();
 await call('workingFolder',{folder:working});
 const made:Record<string,string>={};
 for(const title of ['Timeline scrub lag','Export presets','Render queue stalls','Invoice template']){made[title]=await call('newChat');await call('sidebarChat',{action:'rename',chatId:made[title],name:title});await main.waitForTimeout(20);}
 const lag=made['Timeline scrub lag'],presets=made['Export presets'],queue=made['Render queue stalls'],invoice=made['Invoice template'];
 const studio=await call('savedAppSave',{name:'Frame Studio',stage:'Building',repositories:[appFolder],chatIds:[lag,presets,queue]}),desk=await call('savedAppSave',{name:'Desk',chatIds:[invoice]});
 await call('savedAppTodo',{app:studio.id,title:'Ship the preset importer'});

 // The menu: Open in, the row a chat's menu has, with the app's own three rows.
 await main.locator('[data-chat-id="'+queue+'"] .chat-link').click();await main.getByLabel('Message',{exact:true}).waitFor();
 await main.getByLabel('Show chats for Frame Studio',{exact:true}).click({button:'right'});let menu=main.getByRole('menu',{name:'Frame Studio actions',exact:true});await menu.waitFor();
 assert.deepEqual(await menu.getByRole('menuitem').allTextContents(),['Open app page','Open in','Rename…R','New chat for this appN','Move to folder','Remove app…D']);
 await menu.getByRole('menuitem',{name:'Open in',exact:true}).click();const sub=main.locator('.sidebar-submenu');await sub.waitFor();
 assert.deepEqual(await sub.getByRole('menuitem').allTextContents(),['New window1','Open in Explorer2','Open in terminal3']);
 // Open in terminal on the app: its latest chat, with a terminal of that chat started in the app's own folder.
 await sub.getByRole('menuitem',{name:'Open in terminal',exact:true}).click();for(let n=0;n<150&&!(await call('terminalList',{chatId:queue})).length;n++)await main.waitForTimeout(100);
 const tileTerminal=(await call('terminalList',{chatId:queue}))[0];assert.ok(tileTerminal,"the app's Open in terminal opens a terminal of its latest chat");await main.locator('.workspace-panel').waitFor();
 let prompt='',read=0;for(let n=0;n<150&&!prompt.includes(path.basename(appFolder));n++){const part=await call('terminalRead',{chatId:queue,id:tileTerminal.id,after:read});prompt+=part.data;read=part.offset;await main.waitForTimeout(100);}
 assert.ok(prompt.includes(path.basename(appFolder)),"it starts in the app's folder: "+prompt.slice(-200));await call('terminalClose',{chatId:queue,id:tileTerminal.id});
 await main.getByLabel('Show chats for Frame Studio',{exact:true}).click({button:'right'});await menu.waitFor();await menu.getByRole('menuitem',{name:'Open in',exact:true}).click();await sub.waitFor();
 let opening=app.waitForEvent('window');await sub.getByRole('menuitem',{name:'New window',exact:true}).click();let side=await opening;side.setDefaultTimeout(15000);await side.waitForLoadState();side.on('pageerror',error=>errors.push('app window: '+error.message));
 assert.match(side.url(),new RegExp('#app='+studio.id+'$'));
 const head=side.locator('.app-window-head');await head.waitFor();

 // The window: 1074 × 850 where the screen has room, the app at the head of the list, its chats alone below.
 const size=await app.evaluate(({BrowserWindow,screen},url)=>{const view=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL()===url)!,area=screen.getPrimaryDisplay().workArea;return {bounds:view.getBounds(),area};},side.url());
 assert.equal(size.bounds.width,Math.min(1074,size.area.width));assert.equal(size.bounds.height,Math.min(850,size.area.height));
 assert.equal(await head.locator('.app-window-name strong').innerText(),'Frame Studio');assert.equal(await head.locator('.app-window-name small').innerText(),'Building · 3 chats');
 assert.deepEqual(await head.locator('.app-window-stat span').allTextContents(),['Working','Needs you','To-dos','Updates']);assert.deepEqual(await head.locator('.app-window-stat b').allTextContents(),['0','0','1','0']);
 const boxes=await head.evaluate(el=>{const icon=el.querySelector('.saved-app-icon')!.getBoundingClientRect(),cell=el.querySelector('.app-window-stat')!.getBoundingClientRect();return {icon:[icon.width,icon.height,icon.left],cell:[cell.width,cell.left]};});
 assert.ok(Math.abs(boxes.icon[0]-boxes.cell[0])<1&&Math.abs(boxes.icon[0]-boxes.icon[1])<1&&Math.abs(boxes.icon[2]-boxes.cell[1])<1,'the icon is square, as wide as one count and in line with the first: '+JSON.stringify(boxes));
 assert.equal(await side.locator('.app-rail,.saved-app-tile').count(),0);
 assert.deepEqual((await side.locator('.sidebar-chat .sidebar-chat-title').allTextContents()).sort(),['Export presets','Render queue stalls','Timeline scrub lag']);
 // It opens on the app's latest chat that no window is showing: the main window keeps the one it shows.
 let state=await wait(s=>s.appWindow?.chatId===presets,side);assert.equal(state.appWindow.appId,studio.id);
 assert.deepEqual((await call('state')).chatWindows,[presets]);assert.equal(await side.title(),'Frame Studio · Export presets');
 await side.getByLabel('Message',{exact:true}).waitFor();await side.waitForFunction(()=>!document.querySelector<HTMLTextAreaElement>('[aria-label="Message"]')?.disabled);
 await picture(side,'app-window.png');

 // A click on a chat of the list moves the window to it, and that chat is this window's to write in.
 await side.locator('[data-chat-id="'+lag+'"] .chat-link').click();await wait(s=>s.appWindow?.chatId===lag,side);assert.deepEqual((await call('state')).chatWindows,[lag]);
 await assert.rejects(()=>call('draft',{chatId:lag,text:'stale'}),/open window/);await assert.rejects(()=>invoke(side,'draft',{chatId:presets,text:'bad'}),/another chat/);
 await invoke(side,'modelSelection',{chatId:lag,selected:true});await side.getByLabel('Message',{exact:true}).fill('Remember copperfinch.');await side.getByLabel('Message',{exact:true}).press('Enter');
 await wait(s=>s.turns.some((t:any)=>t.chatId===lag&&t.status==='completed'));assert.match(await side.locator('.messages').innerText(),/copperfinch/);
 // The chat the main window shows comes over when it is picked here.
 await side.locator('[data-chat-id="'+queue+'"] .chat-link').click();await wait(s=>s.appWindow?.chatId===queue,side);await main.waitForFunction(()=>document.querySelector<HTMLTextAreaElement>('[aria-label="Message"]')?.disabled);

 // A chat at work is counted at the head, and a click on the count shows it.
 await invoke(side,'modelSelection',{chatId:queue,selected:true});await side.getByLabel('Message',{exact:true}).fill('SLOW_FIXTURE');await side.getByLabel('Message',{exact:true}).press('Enter');
 await head.locator('.app-window-stat.is-working.is-on b').filter({hasText:'1'}).waitFor();
 await side.locator('[data-chat-id="'+lag+'"] .chat-link').click();await wait(s=>s.appWindow?.chatId===lag,side);await head.locator('.app-window-stat.is-working').click();await wait(s=>s.appWindow?.chatId===queue,side);
 await picture(side,'app-window-working.png');
 await invoke(side,'stop',{chatId:queue});await head.locator('.app-window-stat.is-working:not(.is-on)').waitFor();

 // What the window may ask: its app and its app's chats, and no other's.
 await assert.rejects(()=>invoke(side,'sidebarChat',{action:'rename',chatId:invoice,name:'Taken'}),/not one of this app/);
 await assert.rejects(()=>invoke(side,'appWindowChat',{chatId:invoice}),/not one of this app/);
 await assert.rejects(()=>invoke(side,'savedAppSave',{id:desk.id,name:'Taken'}),/another app/);await assert.rejects(()=>invoke(side,'savedAppTodo',{app:desk.id,title:'Taken'}),/another app/);
 await assert.rejects(()=>invoke(side,'savedAppRemove',{id:studio.id}));await assert.rejects(()=>invoke(side,'workingFolder',{folder:working}));await assert.rejects(()=>call('appWindowChat',{chatId:queue}),/app's own window/);

 // New chat makes a chat of this app and shows it.
 await side.getByRole('button',{name:'New chat',exact:true}).click();
 state=await wait(s=>s.savedApps.find((a:any)=>a.id===studio.id).chatIds.length===4&&!!s.appWindow?.chatId&&![lag,presets,queue].includes(s.appWindow.chatId),side);const fresh=state.appWindow.chatId;
 await head.locator('.app-window-name small').filter({hasText:'Building · 4 chats'}).waitFor();

 // A double-click on the icon: the app's page where the chat was, with the window's own buttons and the way back.
 await head.locator('.saved-app-icon').dblclick();const overview=side.locator('.app-overview');await overview.waitFor();assert.equal(await side.title(),'Frame Studio');
 assert.equal(await side.locator('.app-window-chat').isHidden(),true);assert.equal(await overview.locator('.app-window-buttons button').count(),2);
 await overview.getByLabel('New to-do',{exact:true}).fill('Tidy the export dialog');await overview.getByLabel('New to-do',{exact:true}).press('Enter');await head.locator('.app-window-stat.is-todos b').filter({hasText:'2'}).waitFor();
 await picture(side,'app-window-page.png');
 await overview.locator('.app-back-pill').click();await overview.waitFor({state:'hidden'});assert.equal(await side.locator('.app-window-chat').isVisible(),true);assert.equal((await invoke(side,'state')).appWindow.chatId,fresh);
 await head.locator('.app-window-stat.is-todos').click();await overview.waitFor();await side.locator('[data-chat-id="'+queue+'"] .chat-link').click();await overview.waitFor({state:'hidden'});await wait(s=>s.appWindow?.chatId===queue,side);

 // A chat's menu here: Open in without the main window's split view and panes. Its terminal opens beside the chat.
 await side.locator('[data-chat-id="'+queue+'"]').click({button:'right'});await side.getByRole('menuitem',{name:'Open in',exact:true}).click();const chatSub=side.locator('.sidebar-submenu');await chatSub.waitFor();
 assert.deepEqual(await chatSub.getByRole('menuitem').allTextContents(),['New window1','Open in Explorer2','Open in terminal3']);
 await chatSub.getByRole('menuitem',{name:'Open in terminal',exact:true}).click();for(let n=0;n<150&&!(await invoke(side,'terminalList',{chatId:queue})).length;n++)await side.waitForTimeout(100);
 let terminals=await invoke(side,'terminalList',{chatId:queue});assert.equal(terminals.length,1);await side.locator('.workspace-panel').waitFor();await invoke(side,'terminalClose',{chatId:queue,id:terminals[0].id});
 // An app's Open in terminal: a terminal of the chat that starts in the app's own folder.
 const terminal=await invoke(side,'terminalOpen',{chatId:queue,appId:studio.id});let text='',at=0;for(let n=0;n<150&&!text.includes(path.basename(appFolder));n++){const part=await invoke(side,'terminalRead',{chatId:queue,id:terminal.id,after:at});text+=part.data;at=part.offset;await side.waitForTimeout(100);}
 assert.ok(text.includes(path.basename(appFolder)),"the terminal starts in the app's folder: "+text.slice(-200));await invoke(side,'terminalClose',{chatId:queue,id:terminal.id});
 await assert.rejects(()=>call('terminalOpen',{chatId:invoice,appId:studio.id}),/not one of this app/);

 // New window for the chat shown: it leaves for a window of its own, and the app's window shows the app's page.
 await side.locator('[data-chat-id="'+queue+'"]').click({button:'right'});await side.getByRole('menuitem',{name:'Open in',exact:true}).click();opening=app.waitForEvent('window');await chatSub.getByRole('menuitem',{name:'New window',exact:true}).click();
 const own=await opening;await own.waitForLoadState();assert.match(own.url(),new RegExp('#chat='+queue+'$'));await wait(s=>s.appWindow?.chatId===null,side);await overview.waitFor();
 // Picked in the list while it is open elsewhere, it stays in its own window.
 await side.locator('[data-chat-id="'+queue+'"] .chat-link').click();await side.waitForTimeout(300);assert.equal((await invoke(side,'state')).appWindow.chatId,null);
 await invoke(own,'window',{action:'close'});await wait(s=>!s.chatWindows.includes(queue));

 // Back to the main window from here: the app's window stays, on the app's page. A deleted chat leaves it the same way.
 await side.locator('[data-chat-id="'+lag+'"] .chat-link').click();await wait(s=>s.appWindow?.chatId===lag,side);await invoke(side,'openMainChat',{chatId:lag});
 state=await wait(s=>s.appWindow?.chatId===null,side);assert.ok(appPage(),'the app window is still open');assert.deepEqual((await call('state')).chatWindows,[]);
 await side.locator('[data-chat-id="'+fresh+'"] .chat-link').click();await wait(s=>s.appWindow?.chatId===fresh,side);await invoke(side,'sidebarChat',{action:'delete',chatId:fresh});
 await wait(s=>s.appWindow?.chatId===null&&!s.chats.some((c:any)=>c.id===fresh),side);assert.ok(appPage());
 // A chat unlinked from the app leaves the window too.
 await side.locator('[data-chat-id="'+presets+'"] .chat-link').click();await wait(s=>s.appWindow?.chatId===presets,side);await call('savedAppLink',{id:studio.id,chatId:presets,linked:false});
 await wait(s=>s.appWindow?.chatId===null,side);await call('savedAppLink',{id:studio.id,chatId:presets,linked:true});
 await side.locator('[data-chat-id="'+presets+'"] .chat-link').click();await wait(s=>s.appWindow?.chatId===presets,side);

 // It comes back after a restart, on the chat it showed.
 await app.evaluate(({app})=>app.quit());await app.close();app=await launch();main=await mainWindow(app);await wakeWindows(app);main.setDefaultTimeout(15000);main.on('pageerror',error=>errors.push('main: '+error.message));
 await wait(s=>s.backend==='ready');for(let n=0;n<100&&!appPage();n++)await main.waitForTimeout(100);side=appPage()!;assert.ok(side,'the app window is restored');side.setDefaultTimeout(15000);side.on('pageerror',error=>errors.push('app window: '+error.message));
 await side.locator('.app-window-head').waitFor();await wait(s=>s.appWindow?.chatId===presets,side);assert.deepEqual((await call('state')).chatWindows,[presets]);

 // Removing the app closes its window; its chats stay.
 await call('savedAppRemove',{id:studio.id});for(let n=0;n<100&&appPage();n++)await main.waitForTimeout(100);assert.equal(appPage(),undefined);
 state=await wait(s=>!s.chatWindows.length);assert.ok(state.chats.some((c:any)=>c.id===presets));
 assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(w=>w.isVisible())),false);assert.deepEqual(errors,[]);
 console.log('PASS app window: menu, size, head, list, chat switch, page, terminal, new window, return to main, delete, unlink, restart, removed app. '+data);
}finally{await app.evaluate(({app})=>app.quit()).catch(()=>{});await app.close().catch(()=>{});fake.kill();await fs.rm(appFolder,{recursive:true,force:true}).catch(()=>{});execFileSync(PYTHON,['-c',"import sys;sys.path.insert(0,'backend');import windows_credentials as v;[v.delete(sys.argv[1]+'/'+s) for s in ('deepseek','encryption')]",namespace],{windowsHide:true,stdio:'ignore'});}
