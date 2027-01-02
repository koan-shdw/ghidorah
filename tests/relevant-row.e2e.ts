// The chat window's row of the one relevant link and the one relevant picture or page (Koan 2027-01-02, his pick:
// version 1 of notes/mockups/relevant). A hidden test copy with made-up chats put straight into its own database: no
// account, no model, no download. A link press is caught in the test copy, so no browser opens.
import {_electron as electron} from 'playwright';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {Store} from '../app/store';
import type {Chat,Turn} from '../app/types';

const root=process.cwd(),data=await fs.mkdtemp(path.join(root,'work','relevant-row-')),folder=await fs.mkdtemp(path.join(os.tmpdir(),'tris-relevant-row-'));
execFileSync('git',['init','-q'],{cwd:folder,windowsHide:true});
await fs.writeFile(path.join(folder,'opening-night.html'),'<!doctype html><html><head><title>Opening night</title></head><body style="margin:0;background:#f4f1ea;font:16px sans-serif"><h1 style="margin:24px">Still Water</h1><p style="margin:24px">Friday 15 January, doors 19:00</p><div style="height:900px"></div></body></html>');
const LINK='https://example.org/preview/opening-night';
const store=new Store(path.join(data,'chat.sqlite')),project=store.project(folder);
const say=(chatId:string,prompt:string,text:string,ago:number)=>{const turn=store.accept(crypto.randomUUID(),chatId,prompt);store.update<Turn>('turn',turn.id,{text,status:'completed',created:Date.now()-ago*60_000});return turn.id;};
const filler=Array.from({length:14},(_,line)=>'Line '+(line+1)+' of a long reply that fills the window.').join('\n\n');
// One chat whose newest reply shows a page and holds a link, under an older long reply.
const page=store.chat(project.id);store.update<Chat>('chat',page.id,{title:'Opening night page'});
say(page.id,'Compare the two pages.',filler,50);
const shows=say(page.id,'Do all three and show me.','All three are in.\n\n::preview{file="opening-night.html"}\n\nThe same page is up for you to look at on your phone: '+LINK+'\n\nTwo things are yours to decide.',4);
// One chat that has moved on: its link is older than the replies the row looks at.
const moved=store.chat(project.id);store.update<Chat>('chat',moved.id,{title:'Print prices'});
say(moved.id,'Where do they sell it?','Here: https://example.net/prints\n\n'+filler,40);
for(const ago of [30,20,10])say(moved.id,'And then?','Words only, nothing to open.',ago);
store.db.close();

const app=await electron.launch({executablePath:process.env.TRISMEGISTUS_EXE,args:process.env.TRISMEGISTUS_EXE?['--hidden','--disable-gpu']:[root,'--hidden','--disable-gpu'],env:{...process.env,TRISMEGISTUS_TEST_DATA:data},timeout:60000});
await app.evaluate(({app,BrowserWindow,webContents,shell})=>{BrowserWindow.prototype.show=function(){};BrowserWindow.prototype.showInactive=function(){};BrowserWindow.prototype.focus=function(){};for(const contents of webContents.getAllWebContents())contents.setAudioMuted(true);app.on('web-contents-created',(_event,contents)=>contents.setAudioMuted(true));(globalThis as any).openedLinks=[];shell.openExternal=async url=>{(globalThis as any).openedLinks.push(url);};});
async function stop(){try{await Promise.race([app.evaluate(({app})=>app.quit()).then(()=>app.close()),new Promise((_,reject)=>setTimeout(()=>reject(Error('quit')),8000))]);}catch{const pid=app.process().pid;if(pid)try{execFileSync('taskkill',['/PID',String(pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});}catch{}}}
try{
 const view=await app.firstWindow();view.setDefaultTimeout(15000);
 await app.evaluate(({BrowserWindow},target)=>{BrowserWindow.getAllWindows().find(w=>w.webContents.getURL()===target)!.setBounds({x:0,y:0,width:1440,height:900});},view.url());
 await view.evaluate('window.__name=window.__name||(f=>f)');
 const call=(method:string,args:any={})=>view.evaluate(({method,args})=>window.desktop.invoke(method,args),{method,args});
 const wait=async(check:()=>Promise<boolean>,label:string,timeout=20000)=>{for(const end=Date.now()+timeout;Date.now()<end;await view.waitForTimeout(100))if(await check())return;throw Error('Timed out: '+label);};
 await wait(async()=>(await call('state')).backend==='ready','backend ready',90000);
 await call('wizardFinish').catch(()=>{});await view.keyboard.press('Escape');await view.waitForTimeout(600);
 await view.evaluate(()=>{for(const shut of document.querySelectorAll<HTMLElement>('dialog[open] [aria-label="Close"],dialog[open] .dialog-close'))shut.click();});
 const open=async(chatId:string)=>{await view.locator('.sidebar-chat[data-chat-id="'+chatId+'"] .chat-link').first().evaluate((element:HTMLElement)=>element.click());await main.getByLabel('Message',{exact:true}).waitFor();await view.waitForTimeout(1500);};
 const main=view.getByRole('region',{name:'Main chat',exact:true}),row=main.locator('.relevant-row'),transcript=main.locator('.transcript');
 const scrollTo=(where:'top'|'end')=>transcript.evaluate((element,where)=>{element.scrollTop=where==='top'?0:element.scrollHeight;},where);
 const box=()=>main.locator('.composer-box').evaluate(element=>{const rect=element.getBoundingClientRect();return [Math.round(rect.left),Math.round(rect.top),Math.round(rect.right),Math.round(rect.bottom)];});

 // At the end of the chat the link and the page are in view: nothing is on the message box.
 await open(page.id);await scrollTo('end');await view.waitForTimeout(800);
 assert.equal(await row.count(),0,'the link and the page can be seen in the chat, so there is no row');
 const before=await box();

 // Scrolled away from them: the link at the left, the page at the right, on the message box.
 await scrollTo('top');await row.locator('.relevant-link').waitFor();await row.locator('.relevant-media').waitFor();
 const link=row.locator('.relevant-link .relevant-open'),media=row.locator('.relevant-media .relevant-open');
 assert.equal(await link.locator('span').first().innerText(),'example.org/preview/opening-night');
 assert.equal(await link.getAttribute('title'),LINK);
 assert.equal(await link.locator('small').innerText(),'waits for your answer','its reply is the chat\'s last word');
 assert.equal((await media.innerText()).trim(),'opening-night.html');
 assert.match(await media.locator('.relevant-mini iframe').getAttribute('src')||'',/^tris-inline:\/\/[^/]+\/opening-night\.html$/);
 assert.deepEqual(await box(),before,'the row moves nothing: the message box lies where it lay');
 const placed=await row.evaluate(element=>{
  const rect=(part:Element)=>{const r=part.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom};};
  const own=rect(element),box=rect(element.closest('.composer')!.querySelector('.composer-box')!),link=rect(element.querySelector('.relevant-link')!),media=rect(element.querySelector('.relevant-media')!),gap=element.querySelector('.relevant-gap')!.getBoundingClientRect();
  const under=document.elementFromPoint(gap.left+gap.width/2,gap.top+gap.height/2);
  return {slot:!!element.parentElement?.classList.contains('composer-above'),first:element.parentElement?.firstElementChild===element,aboveBox:own.bottom<=box.top,inside:own.left>=box.left&&own.right<=box.right,linkLeft:link.left-box.left,mediaRight:box.right-media.right,order:link.right<media.left,height:Math.round(link.bottom-link.top),throughGap:!!under&&!under.closest('.relevant-row')};
 });
 assert.deepEqual({...placed,linkLeft:placed.linkLeft<12,mediaRight:placed.mediaRight<12},{slot:true,first:true,aboveBox:true,inside:true,linkLeft:true,mediaRight:true,order:true,height:28,throughGap:true},JSON.stringify(placed));

 // A press on the link opens its address; a press on the page opens it large, as Preview in app does.
 await link.click();
 await wait(async()=>(await app.evaluate(()=>(globalThis as any).openedLinks as string[])).includes(LINK),'the link opened');
 await media.click();
 await wait(async()=>(await app.evaluate(({webContents})=>webContents.getAllWebContents().map(contents=>contents.getURL()))).some(url=>url.startsWith('tris-preview:')&&url.endsWith('opening-night.html')),'the page opened large');

 // Back at the end of the chat both leave; away from it both return.
 await scrollTo('end');await wait(async()=>await row.count()===0,'the row leaves while both are in view');
 await scrollTo('top');await row.locator('.relevant-link').waitFor();await row.locator('.relevant-media').waitFor();

 // The cross puts one away, and it stays away after the window is drawn again.
 await row.getByRole('button',{name:'Put this link away',exact:true}).click();
 await wait(async()=>await row.locator('.relevant-link').count()===0,'the link is put away');
 assert.equal(await row.locator('.relevant-media').count(),1,'the page stays');
 assert.deepEqual(await view.evaluate(chatId=>JSON.parse(localStorage.getItem('relevant-away')||'{}')[chatId],page.id),{link:shows+' '+LINK});

 // A chat that has moved on: its one link is older than its last three replies, so nothing shows anywhere in it.
 await open(moved.id);await scrollTo('top');await view.waitForTimeout(1200);assert.equal(await row.count(),0,'an old link is not relevant');
 await scrollTo('end');await view.waitForTimeout(600);assert.equal(await row.count(),0);

 // Back in the first chat the link is still away and the page still offered.
 await open(page.id);await scrollTo('top');await row.locator('.relevant-media').waitFor();
 assert.equal(await row.locator('.relevant-link').count(),0,'put away stays put away');
 await row.getByRole('button',{name:'Put this picture or page away',exact:true}).click();
 await wait(async()=>await row.count()===0,'with both put away there is no row');
 console.log('PASS relevant row: hidden while in view, link and page on the message box when scrolled away, opens both, put away, nothing for a chat that has moved on');
}catch(error){console.error(error);await fs.writeFile(path.join(data,'failure.txt'),String(error));console.log(data);throw error;}finally{
 await stop();
 try{execFileSync(path.join(root,'runtime/python/cpython-3.12.10-windows-x86_64-none/python.exe'),['-c',"import sys;sys.path.insert(0,'backend');import windows_credentials as v;v.delete(sys.argv[1])",'Trismegistus/Test/'+path.basename(data)+'/encryption'],{cwd:root,windowsHide:true});}catch{}
}
