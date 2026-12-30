// Nothing the message box shows may move the chat (2026-12-30). Before, a draft typed while a reply ran added a
// "Send now" button to the box's bottom row, which pushed the model chips onto one more line, and a line of words under
// the box: the end of the chat jumped up 49 px at a box 602 px wide, 81 px with the Send now switch on, and 120 px for
// attached files. This holds one chat in each of those states and requires the end of the chat, the box and every chip
// to stay where they are, at the window's own width and with the box held to 602 px and four chips.
import {_electron as electron} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {Backend,PYTHON} from '../app/backend';
import {mainWindow,pollState,wakeWindows} from './fixtures/poll-state';

const root=process.cwd(),data=await fs.mkdtemp(path.join(root,'work','message-box-still-')),folder=await fs.mkdtemp(path.join(root,'work','workspace-message-box-still-')),namespace='Trismegistus/Test/'+path.basename(data);
const host=new Backend(root,data,namespace,()=>{});await host.host('initialize');await host.host('save_key',{key:'synthetic-deepseek-regression-credential'});
const fake=spawn(PYTHON,['tests/fake_provider.py'],{windowsHide:true,stdio:'pipe',env:{...process.env,FIXTURE_RECORDS:path.join(data,'provider-requests.jsonl')}}),lines=createInterface({input:fake.stdout}),[line]=await once(lines,'line');
const app=await electron.launch({executablePath:process.env.TRISMEGISTUS_EXE,args:process.env.TRISMEGISTUS_EXE?['--hidden','--disable-gpu']:[root,'--hidden','--disable-gpu'],env:{...process.env,TRISMEGISTUS_TEST_DATA:data,TRISMEGISTUS_TEST_PROVIDER_URL:JSON.parse(line).url,TRISMEGISTUS_TEST_CLAUDE:path.join(root,'tests/fixtures/claude-cli.mjs'),TRISMEGISTUS_TEST_CLAUDE_NODE:process.execPath}});
try{
 const page=await mainWindow(app),call=(method:string,args:any={})=>page.evaluate(({method,args})=>window.desktop.invoke(method,args),{method,args});
 await pollState(page,s=>s.backend==='ready'&&!!s.availableModels?.includes('deepseek-flash')&&!!s.claude?.models?.length);await call('workingFolder',{folder});
 await wakeWindows(app);page.setDefaultTimeout(20000);const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await app.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].setBounds({x:0,y:0,width:1280,height:900});});
 const pictures=path.join(root,'work','desktop-tests','pictures','message-box-still');await fs.mkdir(pictures,{recursive:true});
 const shot=async(name:string)=>{const png=await app.evaluate(async({BrowserWindow})=>{const w=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('index.html'))!;await w.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});await new Promise(r=>setTimeout(r,300));return (await w.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG().toString('base64');});await fs.writeFile(path.join(pictures,name+'.png'),Buffer.from(png,'base64'));};
 const click=(locator:any)=>locator.first().evaluate((element:HTMLElement)=>element.click());
 const chatId=await call('addProject',{folder}) as string,project=(await call('state')).chats.find((c:any)=>c.id===chatId).projectId;await call('mode',{projectId:project,mode:'bypass'});
 await call('addModel',{chatId,model:'claude-code:haiku'});
 if(await page.getByLabel('Close settings',{exact:true}).count())await click(page.getByLabel('Close settings',{exact:true}));
 await click(page.locator('[data-chat-id="'+chatId+'"] .chat-link'));
 const main=page.getByRole('region',{name:'Main chat',exact:true}),box=main.getByLabel('Message',{exact:true});await box.waitFor();
 const send=async(text:string)=>{const id=crypto.randomUUID();await call('submit',{id,chatId,text,selected:true});return id;};
 const finished=(id:string)=>pollState(page,s=>['completed','stopped','failed','interrupted'].includes(s.turns.find(t=>t.id===id)?.status||''),90000);
 const running=async()=>{const id=await send('SLOW_FIXTURE stream a long answer');await pollState(page,s=>(s.turns.find(t=>t.id===id)?.text||'').length>20,60000);return id;};
 const stop=async(id:string)=>{await call('stop',{chatId});await finished(id);};
 await finished(await send('Say one short line.'));

 // Where things are: the end of the chat, the box, the bottom row's buttons and every chip. No named function in here:
 // the test loader wraps one in a helper the page does not have.
 const measure=()=>page.evaluate(()=>new Promise<Record<string,any>>(done=>requestAnimationFrame(()=>setTimeout(()=>{
  const m=document.querySelector('[aria-label="Main chat"]')!,[box,area0,state,mic,send]=['.composer-box','.composer-box textarea','.dock-status','.dictation-anchor','.composer-toolbar>.send'].map(selector=>{const e=m.querySelector(selector);if(!e)return null;const b=e.getBoundingClientRect();return [b.left,b.top,b.width,b.height].map(Math.round);});
  const corner=m.querySelector('.composer-corner'),area=m.querySelector('.composer-box textarea')!,boxRect=m.querySelector('.composer-box')!.getBoundingClientRect(),cornerRect=corner!.getBoundingClientRect();
  done({end:Math.round(m.querySelector('.transcript')!.getBoundingClientRect().bottom),box,area:area0,state,mic,send,
   chips:[...m.querySelectorAll('.dock-setup>.choice-menu,.dock-setup .model-pill')].map(e=>{const b=e.getBoundingClientRect();return [b.left,b.top,b.width].map(Math.round).join(',');}).join(' '),
   corner:Math.round(cornerRect.width),cornerText:(corner as HTMLElement).innerText.replace(/\s+/g,' ').trim(),cornerInside:!cornerRect.width||cornerRect.left>=boxRect.left&&cornerRect.right<=boxRect.right&&cornerRect.top>=boxRect.top&&cornerRect.bottom<=boxRect.bottom,
   clear:parseFloat(getComputedStyle(area).paddingRight),under:Math.round(m.querySelector('.bottom-area')!.getBoundingClientRect().bottom-boxRect.bottom),old:m.querySelectorAll('.correction-option,.composer-toolbar>.send-other,.dock-under').length});
 },250))));
 const still=(name:string,now:Record<string,any>,base:Record<string,any>)=>{for(const key of ['end','box','area','state','mic','send','chips','under'])assert.deepEqual(now[key],base[key],name+': '+key+' moved: '+JSON.stringify(base[key])+' -> '+JSON.stringify(now[key]));assert.equal(now.old,0,name+': nothing in the old places');assert.equal(now.cornerInside,true,name+': the corner lies inside the box');assert.ok(now.clear>=now.corner,name+': the words keep clear of the corner: '+now.clear+' < '+now.corner);};

 async function everyState(label:string,prepare:()=>Promise<void>){
  await prepare();const base=await measure();assert.equal(base.corner,0,label+': the corner is empty at rest: '+base.cornerText);await shot(label+'-1-rest');
  await box.fill('A draft at rest');await prepare();still(label+' draft at rest',await measure(),base);
  let slow=await running();await box.fill('');await prepare();still(label+' reply runs',await measure(),base);
  // The fault: a draft while a reply runs.
  await box.fill('A draft while it works');await prepare();let now=await measure();still(label+' draft while a reply runs',now,base);
  assert.match(now.cornerText,/^Enter waits its turn Send now ?Ctrl ↵$/,label+': '+now.cornerText);await shot(label+'-2-draft-while-running');
  assert.equal(await main.locator('.composer-corner').getByRole('button',{name:'Send now',exact:true}).count(),1);
  await box.fill('');await stop(slow);
  await call('contextSettings',{chatId,sendNow:true});slow=await running();await box.fill('Enter sends this now');await prepare();now=await measure();still(label+' draft with the Send now switch on',now,base);
  assert.match(now.cornerText,/^Enter stops the reply and sends now Wait its turn ?Ctrl ↵$/,label+': '+now.cornerText);await shot(label+'-3-switch-on');
  await box.fill('');await stop(slow);await call('contextSettings',{chatId,sendNow:false});
  // Files for the next message: small, above the box, over the end of the chat.
  await page.evaluate(async chatId=>{const c=document.createElement('canvas');c.width=320;c.height=200;c.getContext('2d')!.fillRect(40,40,200,100);const bytes=Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]),ch=>ch.charCodeAt(0));await window.desktop.invoke('attachmentAdd',{chatId,name:'queue-graph.png',bytes});await window.desktop.invoke('attachmentAdd',{chatId,name:'render-log.txt',bytes:new TextEncoder().encode('frame 240 stalled\n')});},chatId);
  await pollState(page,s=>s.chats.find(c=>c.id===chatId)?.attachments?.length===2,30000);await main.getByLabel('Draft attachments',{exact:true}).waitFor();await prepare();still(label+' files attached',await measure(),base);await shot(label+'-4-files');
  for(const item of (await call('state')).chats.find((c:any)=>c.id===chatId).attachments)await main.getByRole('button',{name:'Remove '+item.name,exact:true}).click();
  await pollState(page,s=>!s.chats.find(c=>c.id===chatId)?.attachments?.length,30000);
  // An error: above the box too.
  await main.getByLabel('Choose attachments',{exact:true}).setInputFiles({name:'too-big.bin',mimeType:'application/octet-stream',buffer:Buffer.alloc(26*1024*1024)});
  await main.locator('.composer-above>.error').waitFor();await prepare();still(label+' an error shows',await measure(),base);await shot(label+'-5-error');
  await main.getByRole('button',{name:'Dismiss error',exact:true}).click();await main.locator('.composer-above>.error').waitFor({state:'detached'});
  still(label+' back at rest',await measure(),base);
  console.log('PASS '+label+': the chat, the box and every chip stay where they are in each state (box '+base.box[2]+' px wide, chat ends at '+base.end+')');
 }
 await everyState('wide',async()=>{});
 // His width on 12-30: the box 602 px wide with four chips, where the old button cost a line of chips. The window
 // cannot go that narrow, so the pane is held to it; the two extra chips are copies of the real ones.
 await page.addStyleTag({content:'.bottom-area{max-width:654px}'});
 await everyState('his-width',()=>page.evaluate(()=>{const row=document.querySelector('[aria-label="Main chat"] .model-pills')!;for(let i=row.querySelectorAll('.model-pill').length;i<4;i++){const copy=row.firstElementChild!.cloneNode(true) as HTMLElement;copy.dataset.copy='1';row.appendChild(copy);}}));
 assert.deepEqual(errors,[]);
}finally{await app.evaluate(({app})=>app.quit()).catch(()=>{});await app.close().catch(()=>{});fake.stdin.end('\n');lines.close();await fs.rm(folder,{recursive:true,force:true});await host.host('delete_key').catch(()=>{});execFileSync(PYTHON,['-c',"import sys;sys.path.insert(0,'backend');import windows_credentials as v;v.delete(sys.argv[1])",namespace+'/encryption'],{windowsHide:true,stdio:'ignore'});}
