// The app's mark before a chat's name (2026-12-29): where a chat's name heads a chat outside an app's own window, the
// chat list's own mark of its app sits before the name. The main window's header, split view, a chat's own window.
// Every name here is made up.
import {_electron as electron} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {Backend,PYTHON} from '../app/backend';
import {mainWindow,wakeWindows} from './fixtures/poll-state';

const root=process.cwd(),data=await fs.mkdtemp(path.join(root,'work/chat-title-app-')),working=await fs.mkdtemp(path.join(root,'work','chat-title-app-workspace-'));
const namespace='Trismegistus/Test/'+path.basename(data),host=new Backend(root,data,namespace,()=>{});
await host.host('initialize');await host.host('save_key',{key:'synthetic-deepseek-regression-credential'});
const fake=spawn(PYTHON,['tests/fake_provider.py'],{windowsHide:true,stdio:'pipe'}),lines=createInterface({input:fake.stdout});const [line]=await once(lines,'line');
const app=await electron.launch({executablePath:process.env.TRISMEGISTUS_EXE,args:process.env.TRISMEGISTUS_EXE?['--hidden']:[root,'--hidden'],env:{...process.env,TRISMEGISTUS_TEST_DATA:data,TRISMEGISTUS_TEST_PROVIDER_URL:JSON.parse(line).url}});
await app.evaluate(({BrowserWindow})=>{BrowserWindow.prototype.show=function(){};BrowserWindow.prototype.showInactive=function(){};BrowserWindow.prototype.focus=function(){};});
const errors:string[]=[];
try{
 const main=await mainWindow(app);await wakeWindows(app);main.setDefaultTimeout(15000);main.on('pageerror',error=>errors.push('main: '+error.message));
 const invoke=(page:any,method:string,args:any={})=>page.evaluate(({method,args}:any)=>window.desktop.invoke(method,args),{method,args});
 const call=(method:string,args:any={})=>invoke(main,method,args);
 const wait=async(check:(s:any)=>boolean,page:any=main)=>{for(let n=0;n<900;n++){const s=await invoke(page,'state');if(check(s))return s;await main.waitForTimeout(100);}throw Error('Timed out');};
 const picture=async(page:any,name:string)=>fs.writeFile(path.join(data,name),Buffer.from(await app.evaluate(async({BrowserWindow},url)=>{const view=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL()===url)!;/* A hidden window draws late: the first capture wakes it, the second is the frame of now. */await view.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});await new Promise(resolve=>setTimeout(resolve,400));return Array.from((await view.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());},page.url())));
 await wait(s=>s.backend==='ready');await call('wizardFinish');if(await main.getByLabel('Close settings',{exact:true}).count())await main.getByLabel('Close settings',{exact:true}).click();
 await call('workingFolder',{folder:working});
 const made:Record<string,string>={};
 for(const title of ['Grocery list','Tile hover card','Render queue stalls']){made[title]=await call('newChat');await call('sidebarChat',{action:'rename',chatId:made[title],name:title});await main.waitForTimeout(20);}
 const grocery=made['Grocery list'],card=made['Tile hover card'],queue=made['Render queue stalls'];
 const icon=await main.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=96;const x=c.getContext('2d')!;x.fillStyle='#7c5cff';x.fillRect(0,0,96,96);return c.toDataURL('image/png');});
 // Frame Studio has a picture, Desk its initials, and one chat is in no app. (A chat belongs to one app.)
 const studio=await call('savedAppSave',{name:'Frame Studio',icon,chatIds:[queue]}),desk=await call('savedAppSave',{name:'Desk',chatIds:[card]});
 await wait(s=>s.savedApps?.length===2);

 // What a bar shows before its chat's name: the mark's size, its distance from the name, the app it names.
 const bar=(page:any,selector:string,name:string)=>page.locator(selector).evaluate((el:HTMLElement,name:string)=>{const mark=el.querySelector<HTMLElement>('.chat-title-app'),box=mark?.getBoundingClientRect(),text=el.querySelector<HTMLElement>(name)!.getBoundingClientRect();return {height:el.getBoundingClientRect().height,size:box?[box.width,box.height]:null,gap:box?Math.round((text.left-box.right)*10)/10:null,apps:mark?.title||'',label:mark?.querySelector('.chat-app-icon')?.getAttribute('aria-label')||'',text:mark?.textContent||'',picture:!!mark?.querySelector('img'),glyph:!!el.querySelector('.code-icon')};},name);
 const header=()=>bar(main,'.primary-chat-pane .titlebar','.chat-title');
 const show=async(id:string,title:string)=>{await main.locator('[data-chat-id="'+id+'"] .chat-link').click();await main.locator('.primary-chat-pane .chat-title').filter({hasText:title}).waitFor();};
 // The list's own mark: what a row shows for its chat.
 const row=(id:string)=>main.locator('[data-chat-id="'+id+'"] .chat-app').evaluate((el:HTMLElement)=>{const face=el.querySelector('.chat-app-icon'),box=face?.getBoundingClientRect();return {size:box?[box.width,box.height]:null,label:face?.getAttribute('aria-label')||'',more:el.querySelector('.chat-app-more')?.textContent||''};});

 // The main window: the mark stands where ⌘ is, at the row's own size, the header's own 9 px from the name.
 await show(queue,'Render queue stalls');let head=await header(),listed=await row(queue);
 assert.deepEqual({apps:head.apps,label:head.label,picture:head.picture,glyph:head.glyph,size:head.size},{apps:'Frame Studio',label:'Frame Studio',picture:true,glyph:false,size:listed.size},'the header has its row\'s mark: '+JSON.stringify({head,listed}));
 assert.deepEqual(head.size,[18,18]);assert.equal(head.gap,9);const tall=head.height;
 await picture(main,'main.png');
 // An app with no picture: its initials, as its row.
 await show(card,'Tile hover card');head=await header();listed=await row(card);assert.deepEqual([head.apps,head.label,head.text,head.picture,head.glyph,head.height],['Desk',listed.label,'DE',false,false,tall]);
 // A chat in no app keeps ⌘, and the bar is as tall.
 await show(grocery,'Grocery list');head=await header();assert.deepEqual([head.size,head.glyph,head.height],[null,true,tall]);

 // Split view: the second chat's own bar. First a chat with no app, for the bar's height without the mark.
 const split=async(id:string)=>{await main.locator('[data-chat-id="'+id+'"]').click({button:'right'});await main.getByRole('menuitem',{name:'Open in',exact:true}).click();const sub=main.locator('.sidebar-submenu');await sub.waitFor();await sub.getByRole('menuitem',{name:'Split view',exact:true}).click();await main.locator('.secondary-chat-pane .job-titlebar').waitFor();};
 const beside=()=>bar(main,'.secondary-chat-pane .job-titlebar','strong');
 await show(queue,'Render queue stalls');await split(grocery);let pane=await beside();assert.deepEqual([pane.size,pane.glyph],[null,false]);const slim=pane.height;
 await main.getByLabel('Close split chat',{exact:true}).click();await main.locator('.secondary-chat-pane').waitFor({state:'detached'});
 await split(card);await main.locator('.secondary-chat-pane .chat-title-app').waitFor();pane=await beside();
 assert.deepEqual([pane.apps,pane.text,pane.picture,pane.size,pane.gap,pane.height],['Desk','DE',false,[18,18],9,slim]);
 head=await header();assert.equal(head.apps,'Frame Studio','the first chat keeps its own mark beside the second');
 await picture(main,'split.png');
 await main.getByLabel('Close split chat',{exact:true}).click();await main.locator('.secondary-chat-pane').waitFor({state:'detached'});

 // A chat's own window: the mark before the name in the window's bar. A chat in no app: the name alone.
 const open=async(id:string)=>{const opening=app.waitForEvent('window');await call('openChatWindow',{chatId:id});const view=await opening;view.setDefaultTimeout(15000);await view.waitForLoadState();view.on('pageerror',error=>errors.push('chat window: '+error.message));await view.getByLabel('Message',{exact:true}).waitFor();return view;};
 let own=await open(queue);await own.locator('.job-titlebar .chat-title-app').waitFor();let top=await bar(own,'.job-titlebar','strong');
 assert.deepEqual([top.apps,top.text,top.picture,top.size,top.gap],['Frame Studio','',true,[18,18],9]);const height=top.height;
 await picture(own,'own-window.png');await invoke(own,'window',{action:'close'});await wait(s=>!s.chatWindows.includes(queue));
 own=await open(grocery);top=await bar(own,'.job-titlebar','strong');assert.deepEqual([top.size,top.height],[null,height]);
 // Linked to an app while its window is open, the mark comes at once.
 await call('savedAppLink',{id:desk.id,chatId:grocery,linked:true});await own.locator('.job-titlebar .chat-title-app').waitFor();assert.equal((await bar(own,'.job-titlebar','strong')).apps,'Desk');
 await invoke(own,'window',{action:'close'});await wait(s=>!s.chatWindows.includes(grocery));

 // Taken off its app, the main window's header goes back to ⌘.
 await show(grocery,'Grocery list');assert.equal((await header()).apps,'Desk');await call('savedAppLink',{id:desk.id,chatId:grocery,linked:false});await main.locator('.primary-chat-pane .titlebar .code-icon').waitFor();assert.equal((await header()).size,null);

 // An app's own window: its head has the app, so the chat's bar has the name alone.
 const opening=app.waitForEvent('window');await call('openAppWindow',{id:studio.id});const side=await opening;side.setDefaultTimeout(15000);await side.waitForLoadState();side.on('pageerror',error=>errors.push('app window: '+error.message));
 await side.locator('.app-window-head').waitFor();await side.locator('.job-titlebar strong').waitFor();assert.equal(await side.locator('.job-titlebar .chat-title-app').count(),0);
 assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(w=>w.isVisible())),false);assert.deepEqual(errors,[]);
 console.log('PASS chat title app: main header (picture, initials, no app), split view, own window, a link made while open, a link taken off, none in an app\'s window. '+data);
}finally{await app.evaluate(({app})=>app.quit()).catch(()=>{});await app.close().catch(()=>{});fake.kill();execFileSync(PYTHON,['-c',"import sys;sys.path.insert(0,'backend');import windows_credentials as v;[v.delete(sys.argv[1]+'/'+s) for s in ('deepseek','encryption')]",namespace],{windowsHide:true,stdio:'ignore'});}
