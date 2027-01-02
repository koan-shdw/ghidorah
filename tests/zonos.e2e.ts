// Zonos 3 Mini as a reply voice (Koan 2026-11-16): Settings › Voice lists Kokoro and Zonos 3 Mini the way Listening
// lists its engines. A Zyphra key is tried on the model list before it is saved, the round mark picks the voice in
// use, a Zonos voice is chosen, and replies are then read through Zyphra: Listen under a reply, the Voices window's
// Play (asked once; the effects are added here), a refusal in words. Zyphra is a stand-in on this computer; the real
// service is never called. The app is driven hidden and muted. The setup wizard's Voice step is the same card.
// One voice for the whole app (Koan 2026-12-12): replies from every window wait in one line, a dictation takes the
// floor back and gives it back, and the Room shows the line as a call: the reply's words and pictures, Hold the line,
// Skip, Read in turn, and Talk, with a stand-in microphone and a stand-in listening service.
import {_electron as electron,type Page,type Locator} from 'playwright';
import {WebSocketServer,type WebSocket} from 'ws';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {Store} from '../app/store';
import type {Chat,Turn} from '../app/types';
import {pollState} from './fixtures/poll-state';

const root=process.cwd(),data=await fs.mkdtemp(path.join(root,'work/zonos-')),folder=await fs.mkdtemp(path.join(os.tmpdir(),'tris-zonos-'));
const store=new Store(path.join(data,'chat.sqlite')),project=store.project(folder),chat=store.chat(project.id),turn=store.accept(crypto.randomUUID(),chat.id,'How did it go?');
store.update<Turn>('turn',turn.id,{text:'Done. The update is out.\n\nTwo things are still open.',status:'completed'});
// Two models in the chat, none picked, for the Room's model box (no model is connected in this copy).
store.update<Chat>('chat',chat.id,{pool:['deepseek-flash','deepseek-pro'],selectedModels:[]});
// A second chat, so the Room has another to turn to.
const other=store.chat(project.id),otherTurn=store.accept(crypto.randomUUID(),other.id,'What is next?');
store.update<Turn>('turn',otherTurn.id,{text:'Nothing yet.',status:'completed'});
// Both were once taken out of the Room (Koan 2026-12-24: his latest chat was missing from it): one by a version that
// left it out for good, one before it was last used. Both are there all the same.
store.put('settings',{id:'voices',room:{kept:[],out:[chat.id,{id:other.id,at:1}],invited:[],muted:[],seats:[]}});store.db.close();
// A picture in the chat's working folder, for a reply that shows one (the Room).
await fs.copyFile(path.join(root,'assets/icon.png'),path.join(folder,'shot.png'));
// And a page, for a reply that shows one (Koan 2026-12-19: the Room showed only its name).
await fs.writeFile(path.join(folder,'page.html'),'<!doctype html><title>Page</title><h1 id="made">A page</h1>');
const KEY='synthetic-zyphra-regression-credential';
function wav(seconds:number){
 const rate=44100,count=Math.round(rate*seconds),bytes=Buffer.alloc(44+count*2);
 bytes.write('RIFF',0);bytes.writeUInt32LE(36+count*2,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);
 bytes.writeUInt32LE(rate,24);bytes.writeUInt32LE(rate*2,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(count*2,40);
 for(let n=0;n<count;n++)bytes.writeInt16LE(Math.round(12000*Math.sin(2*Math.PI*220*n/rate)),44+n*2);
 return bytes;
}
// The stand-in: a key starting "synthetic-" is taken; it lists models, makes 44.1 kHz WAV sound, and refuses the
// text "Too many." as Zyphra refuses a busy account.
const seen:{method:string;url:string;auth:string;body?:any}[]=[];
const zyphra=http.createServer((request,response)=>{
 const auth=String(request.headers.authorization||''),row:{method:string;url:string;auth:string;body?:any}={method:request.method||'',url:request.url||'',auth};
 let text='';request.on('data',chunk=>text+=chunk);request.on('end',()=>{
  if(text)row.body=JSON.parse(text);seen.push(row);
  if(!auth.startsWith('Bearer synthetic-')){response.writeHead(401,{'Content-Type':'application/json'});response.end('{"error":"invalid api key"}');return;}
  if(row.method==='GET'&&row.url==='/api/v1/models'){response.writeHead(200,{'Content-Type':'application/json'});response.end('{"data":[{"id":"zyphra/zonos3-mini"}]}');return;}
  if(row.method==='POST'&&row.url==='/api/v1/audio/speech'){
   if(row.body?.input==='Too many.'){response.writeHead(429,{'Content-Type':'application/json'});response.end('{"error":"rate limited"}');return;}
   // A text that starts "Slow" comes back as eight seconds of sound, so the line can be held, skipped and hushed mid-reply.
   response.writeHead(200,{'Content-Type':'audio/wav'});response.end(wav(/^Slow/.test(row.body?.input||'')?8:0.4));return;
  }
  response.writeHead(404);response.end();
 });
});
zyphra.listen(0,'127.0.0.1');await once(zyphra,'listening');
const speech=()=>seen.filter(row=>row.url==='/api/v1/audio/speech');
// A stand-in for Deepgram's listening, so a dictation can be open while the voice is asked to speak.
const ears={sockets:[] as WebSocket[],server:http.createServer(),wss:new WebSocketServer({noServer:true})};
ears.server.on('upgrade',(request,socket,head)=>ears.wss.handleUpgrade(request,socket,head,ws=>{ears.sockets.push(ws);ws.on('error',()=>{});}));
ears.server.listen(0,'127.0.0.1');await once(ears.server,'listening');
const instance=await electron.launch({executablePath:process.env.TRISMEGISTUS_EXE,args:process.env.TRISMEGISTUS_EXE?['--hidden']:[root,'--hidden'],env:{...process.env,TRISMEGISTUS_TEST_DATA:data,TRISMEGISTUS_TEST_ZYPHRA_URL:'http://127.0.0.1:'+(zyphra.address() as any).port+'/api/v1',TRISMEGISTUS_TEST_DEEPGRAM_WS:'ws://127.0.0.1:'+(ears.server.address() as any).port}});
// Nothing shows on the screen and nothing comes out of the speakers.
await instance.evaluate(({app,BrowserWindow,webContents})=>{BrowserWindow.prototype.show=function(){};BrowserWindow.prototype.showInactive=function(){};BrowserWindow.prototype.focus=function(){};for(const contents of webContents.getAllWebContents())contents.setAudioMuted(true);app.on('web-contents-created',(_event,contents)=>contents.setAudioMuted(true));});
const capture=async(ending:string,name:string)=>{const png=await instance.evaluate(async({BrowserWindow},ending)=>{const view=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith(ending))!;await view.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});await new Promise(r=>setTimeout(r,150));return (await view.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG().toString('base64');},ending);await fs.writeFile(path.join(data,name+'.png'),Buffer.from(png,'base64'));};
const size=(width:number,height:number)=>instance.evaluate(({BrowserWindow},[width,height])=>BrowserWindow.getAllWindows()[0].setSize(width,height),[width,height]);
const NO_TRANSITIONS='*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}';
const slide=(input:Locator,value:number)=>input.evaluate((element,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(element,String(value));element.dispatchEvent(new Event('input',{bubbles:true}));},value);
try{
 const page=await instance.firstWindow();page.setDefaultTimeout(15000);await page.addStyleTag({content:NO_TRANSITIONS});
 const errors:string[]=[];page.on('pageerror',error=>errors.push('main: '+error.message));
 await size(1280,940);await capture('index.html','wake');   // a hidden window draws no frames until it is captured once
 const call=(method:string,args:any={})=>page.evaluate(({method,args})=>window.desktop.invoke(method,args),{method,args});
 let state=await pollState(page,s=>s.backend==='ready');
 assert.deepEqual({engine:state.voices!.engine,ready:state.voices!.ready,zonos:state.voices!.zonos},{engine:'',ready:false,zonos:{connected:false,voice:'Savannah'}});
 await call('wizardFinish');const dialog=page.getByRole('dialog',{name:'Settings',exact:true});await dialog.waitFor();

 // Settings › Voice: Reply voice lists Kokoro on this PC and Zonos 3 Mini online. Nothing is set up: no round mark.
 await dialog.getByRole('navigation',{name:'Settings sections'}).getByRole('button',{name:'Voice',exact:true}).click();
 const group=dialog.getByRole('radiogroup',{name:'Reply voice engine',exact:true}),row=(id:string)=>group.locator('[data-reply-engine="'+id+'"]'),status=(id:string)=>row(id).locator('summary [role=status]').textContent(),shows=(id:string,text:string)=>row(id).locator('summary [role=status]').filter({hasText:text}).waitFor();
 await group.waitFor();assert.deepEqual(await dialog.locator('.settings-card > h3').allTextContents(),['Listening','Reply voice','Google voice · free tier','Conversation voices','Wake word']);
 assert.deepEqual(await group.locator('summary strong').allTextContents(),['Kokoro','Zonos 3 Mini']);
 assert.deepEqual(await group.locator('summary strong + span').allTextContents(),['On this PC · Free','Online · $10 per 1M bytes of text']);
 assert.deepEqual([await status('kokoro'),await status('zonos')],['Not installed','Not connected']);
 assert.equal(await group.getByRole('radio').evaluateAll(marks=>marks.every(mark=>(mark as HTMLInputElement).disabled&&!(mark as HTMLInputElement).checked)),true);
 assert.equal(await row('kokoro').evaluate(element=>(element as HTMLDetailsElement).open),true,'with nothing in use Kokoro is the one shown open');
 await row('kokoro').getByRole('button',{name:'Install · 337 MB',exact:true}).waitFor();
 await assert.rejects(call('speakStart',{id:'early',pieces:['Hello.'],voice:state.voices!.list[0]}),/Install the voice in Voices first/);

 // A refused key says so and saves nothing; trying it makes no sound. A good key connects, and Zonos is in use.
 await row('zonos').locator('summary strong').click();const key=row('zonos').getByLabel('Zyphra API key',{exact:true}),save=row('zonos').getByRole('button',{name:'Save Zyphra connection',exact:true});
 await key.waitFor();assert.equal(await save.isDisabled(),true);
 assert.match(await row('zonos').locator('.supplier-settings').innerText(),/Zyphra lists 1 request at a time and 100 generations a day for this model\. The text of each reply is sent to Zyphra and its sound comes back\./);
 await key.fill('refused-key-for-the-stand-in');await save.click();await dialog.getByRole('alert').filter({hasText:'Zyphra refused the key. Check it in Settings › Voice.'}).waitFor();
 assert.equal((await call('state')).voices.zonos.connected,false);
 await key.fill(KEY);await save.click();state=await pollState(page,s=>s.voices!.engine==='zonos');
 await shows('zonos','In use');assert.equal(await key.inputValue(),'','the key leaves the box once it is saved');assert.equal(await row('zonos').getByRole('radio').isChecked(),true);
 assert.equal(await status('kokoro'),'Not installed');assert.equal(await row('kokoro').getByRole('radio').isDisabled(),true);
 assert.deepEqual(seen.map(request=>[request.method,request.url,request.auth]),[['GET','/api/v1/models','Bearer refused-key-for-the-stand-in'],['GET','/api/v1/models','Bearer '+KEY]],'trying a key reads the model list and makes no sound');
 assert.equal(JSON.stringify(await call('state')).includes(KEY),false,'the key never reaches the window');
 await assert.rejects(call('voicesEngine',{engine:'kokoro'}),/Set this voice up first/);await assert.rejects(call('voicesEngine',{engine:'piper'}),/Choose a reply voice from the list/);
 await assert.rejects(call('voicesZonosKey',{key:'short'}),/Paste the API key/);await assert.rejects(call('voicesZonosVoice',{voice:'Nobody'}),/Choose a Zonos voice/);
 // Disconnect: the key is gone and nothing reads replies; connecting again brings Zonos back in use.
 await row('zonos').getByRole('button',{name:'Disconnect',exact:true}).click();state=await pollState(page,s=>s.voices!.engine==='');await shows('zonos','Not connected');
 await assert.rejects(call('speakStart',{id:'gone',pieces:['Hello.'],voice:state.voices!.list[0]}),/Install the voice in Voices first/);
 await key.fill(KEY);await save.click();state=await pollState(page,s=>s.voices!.engine==='zonos');await shows('zonos','In use');
 // The Zonos voice: Savannah first, the choice saves and shows in the menu.
 const menu=row('zonos').locator('summary[aria-label="Zonos voice"]');assert.equal((await menu.innerText()).replace(/\s*⌄$/,''),'Savannah · American woman');
 await menu.click();await row('zonos').getByRole('radiogroup',{name:'Zonos voice',exact:true}).getByRole('radio',{name:'Rupert · British man',exact:true}).click();
 state=await pollState(page,s=>s.voices!.zonos.voice==='Rupert');await row('zonos').locator('summary[aria-label="Zonos voice"]',{hasText:'Rupert'}).waitFor();
 await capture('index.html','voice-zonos');await page.evaluate(()=>{document.documentElement.dataset.theme='light';});await capture('index.html','voice-zonos-light');await page.evaluate(()=>{document.documentElement.dataset.theme='dark';});
 await size(600,640);await page.waitForTimeout(200);assert.ok(await dialog.locator('.settings-body').evaluate(element=>element.scrollWidth-element.clientWidth)<=1,'nothing runs off the side at the narrowest width');await capture('index.html','voice-zonos-narrow');await size(1280,940);

 // A reply read through Zyphra: one request at a time, the first sentence alone, then the rest; each piece comes back
 // to the window at 24 kHz, then the end.
 await page.evaluate(()=>{(window as any).heard=[];window.desktop.onSpeech((event:any)=>(window as any).heard.push({type:event.type,id:event.id,rate:event.rate,text:event.text}));});
 const heard=(id:string)=>page.evaluate(id=>((window as any).heard as any[]).filter(event=>event.id===id),id),ended=async(id:string)=>{while(!(await heard(id)).some(event=>event.type!=='audio'))await page.waitForTimeout(50);return heard(id);};
 const asked=speech().length;
 assert.deepEqual(await call('speakStart',{id:'zonos-one',pieces:['Hello there.','Second.','Third.'],voice:state.voices!.list[0]}),{started:true});
 assert.deepEqual((await ended('zonos-one')).map(event=>[event.type,event.rate]),[['audio',24000],['audio',24000],['end',undefined]]);
 assert.deepEqual(speech().slice(asked).map(request=>[request.auth,request.body.model,request.body.voice,request.body.input,request.body.response_format]),[
  ['Bearer '+KEY,'zyphra/zonos3-mini','Rupert','Hello there.','wav'],['Bearer '+KEY,'zyphra/zonos3-mini','Rupert','Second. Third.','wav']]);
 // A refusal reaches the window in words.
 assert.deepEqual(await call('speakStart',{id:'zonos-busy',pieces:['Too many.'],voice:state.voices!.list[0]}),{started:true});
 assert.deepEqual((await ended('zonos-busy')).map(event=>[event.type,event.text]),[['error','Zyphra is limiting this account. Zyphra lists 1 request at a time and 100 generations a day.']]);

 // Listen under the reply: read through Zyphra to its end.
 await page.getByRole('button',{name:'Close settings',exact:true}).click();await page.locator('[data-chat-id="'+chat.id+'"] .chat-link').click();
 const listen=page.getByRole('button',{name:'Listen to this reply',exact:true});await listen.waitFor();assert.equal(await listen.getAttribute('title'),'Read this reply aloud · Heart');
 const beforeListen=speech().length;await listen.click();
 while(speech().length===beforeListen)await page.waitForTimeout(50);await listen.waitFor({timeout:30000});
 const read=speech().slice(beforeListen);assert.equal(read[0].body.input,'Done.','the first sentence goes alone');assert.match(read.map(request=>request.body.input).join(' '),/The update is out\. Two things are still open\./);
 assert.ok(read.every(request=>request.body.voice==='Rupert'));assert.equal(await page.locator('.speak-problem').count(),0);

 // The Voices window: Play asks Zyphra once; an effect moved while it plays changes the sound without asking again.
 const errorsIn=(view:Page,name:string)=>view.on('pageerror',error=>errors.push(name+': '+error.message));
 const opened=instance.waitForEvent('window'),[voices]=await Promise.all([opened,call('voicesOpen')]);await voices.waitForLoadState('domcontentloaded');voices.setDefaultTimeout(15000);await voices.addStyleTag({content:NO_TRANSITIONS});errorsIn(voices,'voices');
 const play=voices.getByLabel('Play this voice',{exact:true});await play.waitFor();assert.equal(await play.isDisabled(),false);assert.equal(await voices.getByText('The voice is a one-time download').count(),0);
 const beforePlay=speech().length;await play.click();await voices.locator('.voices-wave.is-live').waitFor({timeout:30000});
 assert.equal(speech().length,beforePlay+1,'the sample is one piece');assert.equal(speech().at(-1)!.body.voice,'Rupert');
 await slide(voices.locator('section[aria-label="Ring machine"]').getByLabel('Amount',{exact:true}),40);await voices.waitForTimeout(700);
 assert.equal(await voices.locator('.voices-wave.is-live').count(),1);assert.equal(speech().length,beforePlay+1,'an effect is added here, so Zyphra is not asked again');
 await capture('#voices','voices-zonos');
 await voices.getByLabel('Stop',{exact:true}).click();assert.equal(await voices.locator('.voices-wave.is-live').count(),0);

 // One voice for the whole app (Koan 2026-12-12). Two windows put replies in the line: the first is read, the second
 // waits its turn, and a reply is taken once however many windows ask. Every chat's title bar shows the mark.
 await call('listeningKey',{engine:'deepgram',key:KEY});   // the listening stand-in takes any key
 await page.evaluate(()=>{(window as any).dictated=[];window.desktop.onDictation(event=>(window as any).dictated.push(event));});
 const voice=state.voices!.list[0],named=(await pollState(page,()=>true)).chats.find(row=>row.id===chat.id)!.title;   // the chat was named after its first message
 const lineNow=async()=>{const view=await call('lineState');return {speaking:view.speaking?.id||'',paused:view.paused?.id||'',waiting:view.waiting.map((row:any)=>row.id) as string[],heard:(view.heard.map((row:any)=>row.id) as string[]).filter(id=>!id.startsWith('say-')),held:view.held as boolean,quiet:view.quiet as boolean};};
 // The reply read by Listen above went through the line too: it is the chat's heard reply until another takes its place.
 assert.deepEqual((await call('lineState')).heard.map((row:any)=>[row.chatId,row.title,/^say-/.test(row.id)]),[[chat.id,named,true]]);
 const until=async(check:(now:Awaited<ReturnType<typeof lineNow>>)=>boolean,what:string)=>{for(let n=0;n<200;n++){const now=await lineNow();if(check(now))return now;await page.waitForTimeout(50);}throw Error('The line never showed: '+what+' · '+JSON.stringify(await lineNow()));};
 assert.deepEqual(await call('lineJoin',{id:'line-a',key:'test:a',pieces:['Slow one.','Slow two.','Slow three.'],voice,chatId:chat.id,turnId:turn.id,pictures:[{href:'shot.png',piece:0},{href:'nowhere.png',piece:9}]}),{joined:true});
 assert.deepEqual(await voices.evaluate(voice=>window.desktop.invoke('lineJoin',{id:'line-b',key:'test:b',pieces:['Hello.'],voice,label:'A sample'}),voice),{joined:true});
 assert.deepEqual(await voices.evaluate(voice=>window.desktop.invoke('lineJoin',{id:'line-a',key:'test:a',pieces:['Slow one.'],voice}),voice),{joined:false},'a reply is taken into the line once');
 assert.deepEqual(await lineNow(),{speaking:'line-a',paused:'',waiting:['line-b'],heard:[],held:false,quiet:false});
 const spokenNow=(await call('lineState')).speaking;assert.deepEqual({title:spokenNow.title,pictures:spokenNow.pictures,shown:spokenNow.shown,text:spokenNow.text},{title:named,pictures:1,shown:[{href:'shot.png',piece:0}],text:['Slow one.','Slow two.','Slow three.']},'a picture outside the reply is left out');
 const pill=page.locator('.titlebar .line-pill');await pill.waitFor();assert.match(await pill.innerText(),/1 waiting/);
 await page.locator('.line-mark.is-speaking').waitFor();
 // The voice gives way to the microphone: a dictation takes the floor back, in every window, and stops the Voices
 // editor's loop. Nothing starts while it is open; the reply carries on when it is cancelled.
 await play.click();await voices.locator('.voices-wave.is-live').waitFor({timeout:30000});
 const first=crypto.randomUUID();assert.deepEqual(await call('dictationStart',{id:first,chatId:chat.id,language:'en'}),{device:'deepgram'});
 await voices.locator('.voices-wave.is-live').waitFor({state:'detached'});await play.waitFor();
 assert.deepEqual(await lineNow(),{speaking:'',paused:'line-a',waiting:['line-a','line-b'],heard:[],held:false,quiet:true});
 await page.locator('.line-mark.is-quiet').waitFor();assert.match(await pill.innerText(),/Listening/);
 const quietAt=speech().length;await page.waitForTimeout(600);assert.equal(speech().length,quietAt,'nothing is read aloud over a dictation');
 await call('dictationCancel',{id:first});await until(now=>now.speaking==='line-a'&&!now.quiet,'the reply carrying on after the dictation');
 // A dictation that ends by itself, and one that never opens, hold nothing.
 const second=crypto.randomUUID(),lines=ears.sockets.length;await call('dictationStart',{id:second,chatId:chat.id,language:'en'});
 while(ears.sockets.length===lines)await page.waitForTimeout(50);
 assert.equal((await lineNow()).quiet,true);ears.sockets.at(-1)!.terminate();
 while(!await page.evaluate(id=>((window as any).dictated as any[]).some(event=>event.id===id&&event.type==='error'),second))await page.waitForTimeout(50);
 await until(now=>now.speaking==='line-a'&&!now.quiet,'the reply carrying on after a dictation that ended by itself');
 await assert.rejects(call('dictationStart',{id:'not-an-id',chatId:chat.id,language:'en'}),/Invalid dictation request/);assert.equal((await lineNow()).quiet,false,'a dictation that never opened holds nothing');
 // Hold the line and Carry on; Skip hands the floor to the next window, and the skipped reply counts as heard.
 await call('lineHold',{on:true});assert.deepEqual(await lineNow(),{speaking:'',paused:'line-a',waiting:['line-a','line-b'],heard:[],held:true,quiet:false});assert.match(await pill.innerText(),/Held · 2/);
 await call('lineHold',{on:false});assert.equal((await lineNow()).speaking,'line-a');
 await call('lineSkip');assert.deepEqual(await lineNow(),{speaking:'line-b',paused:'',waiting:[],heard:['line-a'],held:false,quiet:false});
 await until(now=>!now.speaking,'the sample read to its end by the Voices window');await pill.waitFor({state:'detached'});
 assert.deepEqual((await lineNow()).heard,['line-a'],'a voice sample is not kept as heard');

 // The Room: one window for every chat's voice. Its button sits on the rail under Chats (Koan 2026-12-12) and opens
 // it with nothing playing; the mark opens it too. It asks only for what the Room does.
 assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.app-rail button')].slice(0,3).map(button=>button.getAttribute('aria-label'))),['Sidebar','Chats','The Room']);
 const roomOpened=instance.waitForEvent('window');await page.evaluate(()=>{(document.querySelector('.app-rail button[aria-label="The Room"]') as HTMLElement).click();});const room=await roomOpened;await room.waitForLoadState('domcontentloaded');assert.match(room.url(),/#room$/);room.setDefaultTimeout(15000);await room.addStyleTag({content:NO_TRANSITIONS});errorsIn(room,'room');
 // The Room may use the microphone, as a chat's window may (Koan 2026-12-12: the Room was refused it); the Voices
 // window, which never listens, may not.
 const microphone=(view:Page)=>view.evaluate(()=>navigator.permissions.query({name:'microphone' as PermissionName}).then(status=>status.state));
 assert.deepEqual([await microphone(page),await microphone(room),await microphone(voices)],['granted','granted','denied']);
 const tap=(selector:string)=>room.evaluate(selector=>{(document.querySelector(selector) as HTMLElement).click();},selector);
 const mine='.room-card[data-chat-id="'+chat.id+'"]',theirs='.room-card[data-chat-id="'+other.id+'"]',otherNamed=(await pollState(page,()=>true)).chats.find(row=>row.id===other.id)!.title;
 const card=room.locator(mine);await card.waitFor();assert.equal(await room.locator('.room-card').count(),2);assert.equal(await card.locator('b').innerText(),named);assert.equal(await room.locator(theirs).locator('b').innerText(),otherNamed);
 // The wall (Koan 2026-12-22, his pick: version 2 of the mockup): every chat is a card, no chat is open. A card says
 // where its chat stands at its foot and leads with how its last reply begins.
 const stands=async(selector:string)=>(await room.locator(selector+' .room-card-foot>span').first().innerText()).trim();
 assert.deepEqual([await room.locator('.room-cards.is-wall').count(),await room.locator('.room-stage').count()],[1,0]);
 assert.equal(await stands(mine),'Heard');assert.equal(await stands(theirs),'Quiet');assert.equal((await card.locator('.room-q').innerText()).trim(),'Done. The update is out. Two things are still open.','the card leads with how the last reply begins');
 assert.deepEqual(await room.locator('.room-card kbd').allInnerTexts(),['1','2'],'each card shows its key');assert.equal((await room.locator('.room-summary').innerText()).trim(),'Nothing waiting');
 // The Room's own settings sit behind the title bar's menu, each with a tick when on. Keep on top: the window obeys it.
 const roomMenu=room.locator('.kit-menu[role=menu]');
 // (The row is waited for as it should stand: the window is told of a change a moment after main has made it.)
 const setting=async(label:string,ticked:boolean)=>{await tap('.room-more');await roomMenu.locator('button[aria-label="'+label+'"] '+(ticked?'.menu-tick':'.menu-icon')).waitFor();await tap('.kit-menu[role=menu] button[aria-label="'+label+'"]');await roomMenu.waitFor({state:'detached'});};
 await tap('.room-more');await roomMenu.waitFor();assert.deepEqual(await roomMenu.locator('button').evaluateAll(rows=>rows.map(row=>[row.getAttribute('aria-label'),row.querySelector('.menu-tick')!==null])),[['Hands speak by themselves',true],['Working chats say their updates',true],['Keep on top',false]]);
 await capture('#room','room-settings');await room.keyboard.press('Escape');await roomMenu.waitFor({state:'detached'});
 const onTop=()=>instance.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('#room'))!.isAlwaysOnTop());
 assert.equal(await onTop(),false);await setting('Keep on top',false);for(let n=0;n<100&&!await onTop();n++)await page.waitForTimeout(50);assert.equal(await onTop(),true);
 await setting('Keep on top',true);for(let n=0;n<100&&await onTop();n++)await page.waitForTimeout(50);assert.equal(await onTop(),false);
 const bar=await room.evaluate(()=>({width:innerWidth,parts:[...document.querySelectorAll('.room-window>.titlebar>*,.room-window>.titlebar>.window-actions>*')].map(part=>{const box=part.getBoundingClientRect();return [part.className||part.getAttribute('aria-label'),Math.round(box.left),Math.round(box.right)];})}));
 assert.ok(bar.parts.every(part=>(part[2] as number)<=bar.width),'the title bar keeps its switch and buttons inside the window: '+JSON.stringify(bar));
 const reach=(name:string)=>bar.parts.find(part=>String(part[0]).includes(name))!;
 assert.ok((reach('room-more')[2] as number)<=(reach('Minimize')[1] as number)&&(reach('room-summary')[2] as number)<=(reach('room-more')[1] as number),'the summary, the settings button and the window buttons sit side by side: '+JSON.stringify(bar));
 assert.equal(await room.locator('.room-window>.titlebar .kit-switch').count(),0,'the title bar holds no switches');
 // Read updates aloud (Koan 2026-12-20): on unless switched off, kept with the voices; a finished reply has no update
 // line, so nothing is said for it.
 const updatesOn=async()=>(await room.evaluate(()=>window.desktop.invoke('roomState'))).room.updates;
 assert.equal(await updatesOn(),true);
 assert.deepEqual(await room.evaluate(([chatId,turnId])=>window.desktop.invoke('roomSay',{chatId,turnId}),[chat.id,turn.id]),{said:false},'a finished reply says nothing');
 await setting('Working chats say their updates',true);for(let n=0;n<100&&await updatesOn()!==false;n++)await page.waitForTimeout(50);assert.equal(await updatesOn(),false);
 await setting('Working chats say their updates',false);for(let n=0;n<100&&await updatesOn()!==true;n++)await page.waitForTimeout(50);assert.equal(await updatesOn(),true);
 await assert.rejects(room.evaluate(()=>window.desktop.invoke('state')),/Request refused/,'the Room may ask only for its own actions');
 await assert.rejects(room.evaluate(()=>window.desktop.invoke('voicesSave',{})),/Request refused/);
 // Answers on a card (Koan 2026-12-22): the Room may not approve anything by itself. It can only answer what main
 // shows it as waiting for that chat, with one of the answers offered; nothing waits here, so every way is refused.
 await assert.rejects(room.evaluate(()=>window.desktop.invoke('approve',{id:'anything',choice:'once'})),/Request refused/,'the chat window\'s own approval is not the Room\'s to call');
 await assert.rejects(room.evaluate(()=>window.desktop.invoke('answer',{id:'anything',answers:{}})),/Request refused/);
 await assert.rejects(room.evaluate(chatId=>window.desktop.invoke('roomAnswer',{chatId,id:'anything',value:'once'}),chat.id),/That is no longer waiting for an answer/);
 await assert.rejects(room.evaluate(()=>window.desktop.invoke('roomAnswer',{chatId:'nobody',id:'anything',value:'once'})),/Choose a chat in the Room/);
 await assert.rejects(room.evaluate(chatId=>window.desktop.invoke('roomAskSay',{chatId,id:'anything'}),chat.id),/That is no longer waiting for an answer/);
 assert.deepEqual(await room.evaluate(()=>window.desktop.invoke('roomAskOver',{id:'anything'})),{gone:false});
 await assert.rejects(room.evaluate(()=>window.desktop.invoke('lineOnly',{chatId:'nobody'})),/Choose a chat in the Room/);
 // Pressing a chat whose reply has been heard picks it and reads nothing. Play again reads that reply from its start,
 // in the window it came from. The Room shows its words lit piece by piece, and its picture under them.
 await tap(mine);await room.locator(mine+'.is-picked').waitFor();await page.waitForTimeout(400);assert.equal((await lineNow()).speaking,'','a heard reply is not read again by a press');
 // The chat's last reply stays on the stage, greyed, with nothing lit (Koan 2026-12-13): it is read from the chat
 // itself, so it is the reply of the chat's last message, whatever the line was given.
 // A double click opens the chat beside the wall, which becomes a column of cards; Table and Esc go back.
 const dbl=(selector:string)=>room.evaluate(selector=>{document.querySelector(selector)!.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true}));},selector);
 const openChat=async(selector:string)=>{await dbl(selector);await room.locator(selector+'.is-open').waitFor();await room.locator('.room-stage').waitFor();},toTable=async()=>{await tap('.room-back');await room.locator('.room-stage').waitFor({state:'detached'});await room.locator('.room-cards.is-wall').waitFor();};
 assert.equal(await room.locator('.room-back').count(),0);await openChat(mine);assert.deepEqual([await room.locator('.room-cards.is-side').count(),await room.locator('.room-cards.is-wall').count()],[1,0]);
 assert.equal((await room.locator('.room-back').innerText()).trim(),'Table');assert.equal((await lineNow()).speaking,'','opening a chat reads nothing');
 assert.equal((await room.locator('.room-who small').innerText()).trim().toLowerCase(),'heard');assert.match(await room.locator('.room-you').innerText(),/How did it go\?/,'what he last said to it sits above its reply');
 assert.deepEqual(await room.locator('.room-stage .room-play,.room-stage .room-hold,.room-card .room-play').count(),0,'playback is in the foot and nowhere else');
 await room.keyboard.press('Escape');await room.locator('.room-stage').waitFor({state:'detached'});await openChat(mine);
 const keptWords=room.locator('.room-read.is-kept');await keptWords.waitFor();assert.match(await keptWords.innerText(),/^Done\. The update is out\.\s+Two things are still open\./);
 // It is drawn as its chat draws it (Koan 2026-12-19: points and paragraphs came out as one block).
 assert.equal(await keptWords.locator('.room-words p').count(),2,'two paragraphs, as written');
 assert.equal(await keptWords.locator('span.on').count(),0);
 // Two ways to set a sentence (Koan 2026-12-22): a reply this short stands alone as a quote, in the middle of its box.
 assert.equal(await keptWords.getAttribute('data-quote'),'1');assert.equal(await keptWords.evaluate(box=>getComputedStyle(box).justifyContent),'center');
 // One button at the foot (Koan 2026-12-19): Skip while a reply is read, Play when none is. A heard reply plays again.
 const playButton=room.locator('.room-play');assert.equal(await playButton.getAttribute('aria-label'),'Play again','a reply already heard has nothing to skip; it can be heard again');
 const otherReply=await room.evaluate(chatId=>window.desktop.invoke('roomReply',{chatId}),other.id);
 assert.deepEqual({turnId:otherReply.turnId,pieces:otherReply.pieces,pictures:otherReply.pictures},{turnId:otherTurn.id,pieces:['Nothing yet.'],pictures:[]});assert.match(otherReply.text,/Nothing yet/,'the reply as written, for the stage to draw');
 await assert.rejects(room.evaluate(()=>window.desktop.invoke('roomReply',{chatId:'nobody'})),/Choose an available chat/);
 // A chat linked to an app while the Room is open gets the app's icon and name at once, with the chat's own title
 // under the name (Koan 2026-12-13: a chat of an app with an icon showed letters, and tiles of one app could not be told apart).
 assert.equal(await card.locator('.chat-app-icon img').count(),0);assert.equal(await card.locator('.room-card-title').count(),0);
 const icon='data:image/png;base64,'+(await fs.readFile(path.join(root,'assets/icon.png'))).toString('base64'),made=await call('savedAppSave',{name:'Frame Studio',icon});
 await call('savedAppLink',{id:made.id,chatId:chat.id,linked:true});
 await card.locator('.chat-app-icon img').waitFor();assert.equal(await card.locator('b').innerText(),'Frame Studio');assert.equal(await card.locator('.room-card-title').innerText(),named);
 assert.equal(await room.locator('.room-who h2').innerText(),'Frame Studio');assert.equal(await room.locator('.room-stage-top .chat-app-icon img').count(),1);
 await capture('#room','room-kept');
 await call('savedAppLink',{id:made.id,chatId:chat.id,linked:false});await card.locator('.chat-app-icon img').waitFor({state:'detached'});assert.equal(await card.locator('b').innerText(),named);
 // The model box under the chat's name (Koan 2026-12-15, his pick of the mockup's version 7) shows the model the
 // chat answers with and follows the chat; its list is the chat's models. No picker is switched on (Koan 2026-12-24:
 // off until he chooses one), so the list has no row for one and the box names the chat's own model. No model is
 // connected here, so the box says none can answer and the models cannot be picked: picking one is checked in
 // app-management.
 const modelBox=room.locator('.room-model'),boxSays=async()=>(await modelBox.innerText()).replace(/\s+/g,' ').trim();
 await modelBox.waitFor();assert.equal(await boxSays(),'Model No model');
 await call('modelLock',{chatId:chat.id,model:'deepseek-flash'});await room.locator('.room-model',{hasText:'DeepSeek'}).waitFor();assert.equal(await boxSays(),'Model DeepSeek');
 await tap('.room-model');const modelList=room.locator('.kit-menu[role=menu]');await modelList.waitFor();assert.equal(await modelBox.getAttribute('aria-expanded'),'true');
 assert.deepEqual(await modelList.locator('button').evaluateAll(rows=>rows.map(row=>[row.getAttribute('aria-label'),(row as HTMLButtonElement).disabled,row.querySelector('.menu-tick')!==null])),[['DeepSeek',true,true],['DeepSeek Pro',true,false]],'each model of the chat, the one in use ticked');
 await capture('#room','room-model');
 await room.keyboard.press('Escape');await modelList.waitFor({state:'detached'});
 // Nothing picked and nothing always used: the box goes back to the chat's own model.
 await room.evaluate(chatId=>window.desktop.invoke('roomModel',{chatId,model:null}),chat.id);await room.locator('.room-model',{hasText:'No model'}).waitFor();
 const chatNow=(await pollState(page,()=>true)).chats.find(row=>row.id===chat.id)!;assert.deepEqual([chatNow.lockedModel,chatNow.selectedModels],[null,[]]);
 await assert.rejects(room.evaluate(chatId=>window.desktop.invoke('roomModel',{chatId,model:'deepseek-flash'}),chat.id),/Not connected or available/);
 await assert.rejects(room.evaluate(chatId=>window.desktop.invoke('roomModel',{chatId,model:'gpt-elsewhere'}),chat.id),/Add this model to the chat first/);
 await tap(theirs);await room.locator(theirs+'.is-picked').waitFor();assert.equal(await modelBox.count(),0,'a chat with no models of its own has no box');await tap(mine);await room.locator(mine+'.is-picked').waitFor();
 // The tile menu (Koan 2026-12-19, his pick: V3 of the mockup, in the menu grammar): a right-click on a tile names the
 // chat, puts its switches in a strip, and sets out the Room. Keep and Mute are kept; Remove takes the chat out until
 // it is used again or Swap for brings it back, and lists it there.
 await toTable();
 const rightClick=(selector:string)=>room.evaluate(selector=>{const el=document.querySelector(selector)!,box=el.getBoundingClientRect();el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:box.left+10,clientY:box.top+10}));},selector);
 const tileMenu=room.locator('.kit-menu[role=menu]'),places=async()=>(await room.evaluate(()=>window.desktop.invoke('roomState'))).room;
 assert.deepEqual((await places()).places.out,[],'a chat used since it was taken out is off the list of those out');
 await rightClick(theirs);await tileMenu.waitFor();assert.equal(await tileMenu.locator('.menu-head b').innerText(),otherNamed);
 assert.deepEqual(await tileMenu.locator('.menu-quick button').evaluateAll(rows=>rows.map(row=>row.getAttribute('aria-label'))),['Play','Keep in the Room','Mute']);
 assert.deepEqual(await tileMenu.locator('[role=menuitem]:not(.menu-quick *)').evaluateAll(rows=>rows.map(row=>row.getAttribute('aria-label'))),['Voice','Open beside the table','Open chat','Copy last reply','Move to seat','Remove from the Room'],'a chat with no models has no Model row; with no other chats there is no Swap for');
 await capture('#room','room-tile-menu');
 await tap('.kit-menu .menu-quick button[aria-label="Keep in the Room"]');await room.locator(theirs+' .room-card-pics [title="Kept in the Room"]').waitFor();
 await rightClick(theirs);await tap('.kit-menu .menu-quick button[aria-label=Mute]');await room.locator(theirs+' .room-card-pics [title^="Muted"]').waitFor();
 assert.deepEqual({kept:(await places()).places.kept,muted:(await places()).places.muted},{kept:[other.id],muted:[other.id]});
 await rightClick(theirs);await tap('.kit-menu .menu-quick button[aria-label="Let it leave its seat"]');await rightClick(theirs);await tap('.kit-menu .menu-quick button[aria-label=Unmute]');
 for(let n=0;n<100&&((await places()).places.kept.length||(await places()).places.muted.length);n++)await page.waitForTimeout(50);
 const spare=await call('newChat',{projectId:project.id}),spareCard='.room-card[data-chat-id="'+spare+'"]';await room.locator(spareCard).waitFor();
 await rightClick(spareCard);await tap('.kit-menu button[aria-label="Remove from the Room"]');await room.locator(spareCard).waitFor({state:'detached'});
 assert.deepEqual((await places()).removed.map((row:any)=>row.id),[spare],'a removed chat is listed to come back');
 await rightClick(mine);await tileMenu.locator('[aria-label="Swap for"]').waitFor();await room.keyboard.press('Escape');await tileMenu.waitFor({state:'detached'});
 // The menu opens a chat beside the wall too (T).
 await rightClick(mine);await tap('.kit-menu button[aria-label="Open beside the table"]');await room.locator(mine+'.is-open').waitFor();await room.locator('.room-stage').waitFor();
 // The foot's buttons are the kit's Button (Koan 2026-12-19: Play again was as wide as all its words side by side, and
 // Skip sat at its left): as wide as the longest word, and the word it says centred in the same place.
 const wordAt=(selector:string)=>room.evaluate(selector=>{const button=document.querySelector(selector)!,box=button.getBoundingClientRect(),on=button.querySelector('.kit-word.is-on')!.getBoundingClientRect(),words=[...button.querySelectorAll('.kit-word')].map(word=>word.getBoundingClientRect().width);return {width:Math.round(box.width),middle:Math.round((on.left+on.right)/2-box.left),inner:Math.round(button.querySelector('.kit-words')!.getBoundingClientRect().width),longest:Math.round(Math.max(...words))};},selector);
 const playAt=await wordAt('.room-play');assert.equal(playAt.inner,playAt.longest,'as wide as its longest word, not all of them');
 await tap('.room-play');await until(now=>now.speaking==='line-a','the heard reply read again by Play again');
 await room.locator('.room-play[aria-label=Skip]').waitFor();const skipAt=await wordAt('.room-play');
 assert.equal(skipAt.width,playAt.width,'Skip and Play are one width');assert.ok(Math.abs(skipAt.middle-playAt.middle)<=1,'Skip sits where Play again sat: '+JSON.stringify([playAt,skipAt]));
 await room.locator('.room-stage.is-speaking').waitFor();assert.equal(await room.locator('.room-who h2').innerText(),named);
 assert.match(await room.locator('.room-read span.on').innerText(),/^Slow one\./);assert.equal(await room.locator('.room-read span.on .room-mark').count(),1,'a mark sits in the words where the picture is spoken of');
 assert.equal((await room.locator(mine+'.is-speaking .room-card-line').innerText()).trim(),'Slow one.','beside an open chat a card is its name and one line');assert.match(await room.locator('.room-summary').innerText(),/speaking/);
 // The reply's pictures float as one stack at the stage's lower right (Koan 2027-01-02): one picture is one leaf with
 // no count, lit while the voice is at it. A press shows it large, with his answers about it under it.
 const shot=room.locator('.room-stage .room-stack.is-stage .room-leaf img');await shot.waitFor();assert.match((await shot.getAttribute('src'))!,/^tris-inline:\/\/[^/]+\/shot\.png$/);
 await room.waitForFunction(()=>(document.querySelector('.room-stack.is-stage img') as HTMLImageElement).naturalWidth>0);
 assert.equal(await room.locator('.room-stack.is-stage.is-lit').count(),1,'the stack is lit while the voice is at its picture');
 assert.deepEqual([await room.locator('.room-stack.is-stage .room-leaf').count(),await room.locator('.room-stack.is-stage>i').count(),await room.locator('.room-stack.is-side').count()],[1,0,0],'one leaf, no count, and none on the open chat\'s own card');
 assert.ok(await room.locator('.room-stack.is-stage').evaluate(part=>{const a=part.getBoundingClientRect(),b=part.closest('.room-stage')!.getBoundingClientRect();return a.width===240&&a.height===150&&a.right<b.right&&a.bottom<b.bottom;}),'240 by 150, inside the stage');
 await tap('.room-stack.is-stage');await room.locator('.room-stage>.room-large img').waitFor();assert.match(await room.locator('.room-large figcaption').innerText(),/shot\.png · 1 of 1/);
 assert.deepEqual((await room.locator('.room-large-tools .room-button').allInnerTexts()).map(word=>word.trim()),['Approve','Ask for changes','Talk about it','Open in browser']);
 await tap('.room-large');assert.equal(await room.locator('.room-large').count(),0);
 await capture('#room','room-speaking');
 // Hold the line from the Room: the reply stays on the stage, paused; Carry on reads on; Skip ends it.
 const holdButton=room.locator('.room-hold'),holdAt=await wordAt('.room-hold');
 await tap('.room-hold');await room.locator('.room-stage.is-paused').waitFor();assert.equal((await holdButton.innerText()).trim(),'Carry on');
 const carryAt=await wordAt('.room-hold');assert.equal(carryAt.width,holdAt.width,'Hold the line and Carry on are one width');assert.ok(Math.abs(carryAt.middle-holdAt.middle)<=1,'Carry on sits where Hold the line sat');assert.equal((await lineNow()).held,true);
 await tap('.room-hold');await room.locator('.room-stage.is-speaking').waitFor();
 await tap('.room-play');await until(now=>!now.speaking,'the reply skipped from the Room');await keptWords.waitFor();assert.equal(await room.locator('.room-read.is-idle').count(),0,'the last reply stays in place of the empty stage');
 // A long reply scrolls (Koan 2026-12-13: its end could not be read). The words follow the part being read until
 // the owner scrolls away himself, and follow again once he scrolls back to it.
 const long=Array.from({length:60},(_,index)=>'Slow sentence number '+(index+1)+' of a reply much longer than the stage is tall.');
 assert.deepEqual(await call('lineJoin',{id:'line-long',key:'test:long',pieces:long,voice,chatId:chat.id}),{joined:true});await room.locator('.room-stage.is-speaking').waitFor();
 const words=()=>room.evaluate(()=>{const box=document.querySelector('.room-read')!,lit=box.querySelector('span.on'),a=box.getBoundingClientRect(),b=lit?.getBoundingClientRect();return {top:box.scrollTop,tall:box.scrollHeight>box.clientHeight+100,flow:getComputedStyle(box).overflowY,lit:lit?.textContent||'',inSight:!!b&&b.top>=a.top-1&&b.bottom<=a.bottom+1};});
 const readTo=async(piece:number)=>{await call('linePiece',{id:'line-long',piece});await room.locator('.room-read span.on',{hasText:'number '+(piece+1)+' of'}).waitFor();return words();};
 const start=await words();assert.deepEqual({top:start.top,tall:start.tall,flow:start.flow,inSight:start.inSight},{top:0,tall:true,flow:'auto',inSight:true});
 const far=await readTo(45);assert.ok(far.top>0&&far.inSight,'the words follow the part being read: '+JSON.stringify(far));
 await capture('#room','room-long');
 // He scrolls back to the top himself: the words stay where he put them.
 // (His hand on the wheel, then the words moved: to the top, or to where the part being read is.)
 const scrollTo=(where:'top'|'lit')=>room.evaluate(where=>{const box=document.querySelector('.room-read')!,lit=box.querySelector('span.on')!;box.dispatchEvent(new WheelEvent('wheel',{bubbles:true,deltaY:where==='lit'?120:-120}));box.scrollTop=where==='lit'?box.scrollTop+lit.getBoundingClientRect().top-box.getBoundingClientRect().top-10:0;return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(null))));},where);
 await scrollTo('top');const own=await readTo(50);assert.deepEqual({top:own.top,inSight:own.inSight},{top:0,inSight:false},'his own scrolling is not fought');
 await scrollTo('lit');const back=await readTo(58);assert.ok(back.inSight&&back.top>far.top,'scrolled back to the part being read, the words follow again: '+JSON.stringify(back));
 // The reading speed: whoever is speaking starts the part it is in again at the new speed (the speed button did
 // nothing he could hear, 2026-12-13). Zonos reads at one speed, so here only the restart is seen: the part being
 // read is asked for again, by itself.
 const fasterAt=speech().length;await room.evaluate(()=>window.desktop.invoke('lineRate',{rate:1.2}));
 while(!speech().slice(fasterAt).some(request=>request.body.input===long[58]))await page.waitForTimeout(50);
 assert.deepEqual({rate:(await call('lineState')).rate,speaking:(await lineNow()).speaking,piece:(await call('lineState')).speaking.piece},{rate:1.2,speaking:'line-long',piece:58});
 await room.evaluate(()=>window.desktop.invoke('lineRate',{rate:1}));await assert.rejects(room.evaluate(()=>window.desktop.invoke('lineRate',{rate:9})),/Choose a reading speed/);
 // Skip at the foot (Koan 2026-12-19, it was in the big chat's corner): the reply is over and counts as heard,
 // speaking or paused; then the button offers to play it again.
 await tap('.room-play');await until(now=>!now.speaking&&now.heard[0]==='line-long'&&!now.waiting.length,'the reply on the stage skipped');await room.locator('.room-play[aria-label="Play again"]').waitFor();
 assert.deepEqual(await call('lineJoin',{id:'line-p',key:'test:p',pieces:['Slow one.','Slow two.'],voice,chatId:chat.id}),{joined:true});await room.locator('.room-stage.is-speaking').waitFor();
 await tap('.room-hold');await room.locator('.room-stage.is-paused').waitFor();assert.equal(await playButton.getAttribute('aria-label'),'Skip','a reply held part-way can be skipped');await tap('.room-play');
 await until(now=>now.held&&!now.paused&&!now.waiting.length&&now.heard[0]==='line-p','a paused reply skipped from the stage');
 await tap('.room-hold');await until(now=>!now.held,'the line let go');
 // A page the reply shows (Koan 2026-12-19: the Room showed only its name): live and small on its tile, large in the
 // Room, with Open in browser, which opens only a page the reply itself shows.
 assert.deepEqual(await call('lineJoin',{id:'line-page',key:'test:page',pieces:['Slow one.','Slow two.'],voice,chatId:chat.id,turnId:turn.id,pictures:[{href:'page.html',piece:0}]}),{joined:true});
 const pageTile=room.locator('.room-stack.is-stage .room-leaf .room-pic-page iframe');await pageTile.waitFor({state:'attached'});assert.match((await pageTile.getAttribute('src'))!,/^tris-inline:\/\/[^/]+\/page\.html$/);
 await tap('.room-stack.is-stage');const pageLarge=room.locator('.room-large.is-page iframe');await pageLarge.waitFor();
 assert.equal(await room.locator('.room-large-tools .room-button',{hasText:'Open in browser'}).count(),1);
 await assert.rejects(room.evaluate(turnId=>window.desktop.invoke('roomOpenPreview',{turnId,href:'page.html'}),turn.id),/no longer in the chat/,'a page the reply does not show is not opened');
 await capture('#room','room-page');await room.keyboard.press('Escape');await room.locator('.room-large').waitFor({state:'detached'});
 await call('lineSkip');await until(now=>!now.speaking&&now.heard[0]==='line-page','the page reply skipped');
 // Switching chats (Koan 2026-12-12). Pressing another chat stops whoever is speaking, who is set aside half heard and
 // does not start again by itself. Pressing its chat again picks up in the part it was left in; Play again starts over.
 assert.deepEqual(await call('lineJoin',{id:'line-d',key:'test:d',pieces:['Slow one.','Slow two.','Slow three.'],voice,chatId:chat.id}),{joined:true});
 for(let n=0;n<400&&(await call('lineState')).speaking?.piece!==1;n++)await page.waitForTimeout(50);   // the first part is eight seconds long
 assert.equal((await call('lineState')).speaking.piece,1,'the first part has been heard');
 await tap(theirs);await until(now=>!now.speaking,'the voice stopped by turning to another chat');
 assert.deepEqual((await call('lineState')).aside.map((row:any)=>row.id),['line-d']);
 await room.locator(mine+'.is-aside.is-hand').waitFor();assert.equal(await room.locator('.room-who h2').innerText(),otherNamed,'with a chat open, the chat pressed is opened in its place');
 // Turning to a chat with nothing to read holds the line (Koan 2026-12-22), so nobody starts while he talks to it.
 assert.equal((await lineNow()).held,true);await room.locator('.room-hold.is-on').waitFor();assert.match(await room.locator('.room-summary').innerText(),/line held/);
 await page.waitForTimeout(500);assert.equal((await lineNow()).speaking,'','a reply set aside does not start again by itself');
 const resumedAt=speech().length;await tap(mine);await until(now=>now.speaking==='line-d','the half heard reply picked up');
 while(speech().length===resumedAt)await page.waitForTimeout(50);
 assert.equal(speech()[resumedAt].body.input,'Slow two.','it picks up in the part it was left in');assert.equal((await call('lineState')).speaking.piece,1);
 // (The reading picked up above may still be asking for its next part, so the first part is looked for by its words.)
 await tap('.room-play');await until(now=>!now.speaking&&now.heard[0]==='line-d','skipped part-way');
 // Play again reads the chat's last reply, the one on the stage, from its start (Koan 2026-12-19: after Skip it read
 // an older one the line remembered). line-d was not one of the chat's replies, so the chat's own reply is read.
 const againAt=speech().length;await room.locator('.room-play[aria-label="Play again"]').waitFor();await tap('.room-play');
 for(let n=0;n<200&&!speech().slice(againAt).some(request=>request.body.input==='Done.');n++)await page.waitForTimeout(50);
 assert.ok(speech().slice(againAt).some(request=>request.body.input==='Done.'),'Play again reads the reply on the stage, from its start');assert.equal((await call('lineState')).speaking.piece,0);
 assert.match((await lineNow()).speaking,/^room-/);
 await call('lineSkip');await until(now=>!now.speaking&&/^room-/.test(now.heard[0]||''),'the reply skipped');
 // Read in turn off: a reply waits until its chat is pressed. The switch is kept.
 await room.evaluate(()=>window.desktop.invoke('lineTurns',{on:false}));
 assert.deepEqual(await call('lineJoin',{id:'line-c',key:'test:c',pieces:['Hello.'],voice,chatId:chat.id}),{joined:true});
 await page.waitForTimeout(300);assert.deepEqual({speaking:(await lineNow()).speaking,waiting:(await lineNow()).waiting},{speaking:'',waiting:['line-c']});
 await room.locator(mine+'.is-waiting.is-hand').waitFor();assert.equal(await room.locator(mine+' .room-card-mark .room-pill').count(),1,'its hand is up');assert.match((await room.locator('.room-who small').innerText()).toLowerCase(),/^hand up/);
 await tap(mine);await until(now=>now.heard[0]==='line-c'&&!now.speaking,'the waiting reply read once pressed');
 await room.evaluate(()=>window.desktop.invoke('lineTurns',{on:true}));assert.equal((await call('lineState')).turns,true);
 // With a chat open only that chat speaks by itself (Koan 2026-12-22): another chat's reply waits, hand up, until the
 // table is back.
 assert.deepEqual(await call('lineJoin',{id:'line-w',key:'test:w',pieces:['Hello.'],voice,chatId:other.id}),{joined:true});
 await page.waitForTimeout(500);assert.deepEqual({speaking:(await lineNow()).speaking,waiting:(await lineNow()).waiting},{speaking:'',waiting:['line-w']},'the other chat waits while this one is open');
 await room.locator(theirs+'.is-waiting.is-hand').waitFor();
 await toTable();await until(now=>now.heard[0]==='line-w'&&!now.speaking,'the waiting reply read by itself once the table is back');
 // Talking from the Room: its dictation takes the floor like any other, and what it sends goes to the chat picked.
 // Talking to a chat skips its reply (Koan 2026-12-13): once the Room's microphone is open, what that chat was
 // saying is over and counts as heard, and the next chat's reply starts when the Room has listened.
 assert.deepEqual(await call('lineJoin',{id:'line-e',key:'test:e',pieces:['Slow one.','Slow two.'],voice,chatId:chat.id}),{joined:true});
 assert.deepEqual(await call('lineJoin',{id:'line-f',key:'test:f',pieces:['Slow one.'],voice,chatId:other.id}),{joined:true});await until(now=>now.speaking==='line-e','the reply to be talked over');
 // On the wall the one speaking shows its words lit as they are read, and the next one has its hand up.
 await room.locator(mine+'.is-speaking').waitFor();assert.equal(await stands(mine),'Speaking');assert.equal((await room.locator(mine+' .room-fit.is-say span.on').innerText()).trim(),'Slow one.');
 await room.locator(theirs+'.is-waiting.is-hand').waitFor();assert.equal(await stands(theirs),'Speaks next');assert.equal(await room.locator(theirs+' .room-card-mark .room-pill').count(),1);
 assert.equal((await room.locator('.room-summary').innerText()).trim(),'1 with news · '+named+' speaking');await capture('#room','room-wall');
 const third=crypto.randomUUID();assert.deepEqual(await room.evaluate(({id,chatId})=>window.desktop.invoke('dictationStart',{id,chatId,language:'en'}),{id:third,chatId:chat.id}),{device:'deepgram'});
 const talkedOver=await lineNow();assert.deepEqual({speaking:talkedOver.speaking,paused:talkedOver.paused,waiting:talkedOver.waiting,heard:talkedOver.heard[0],quiet:talkedOver.quiet},{speaking:'',paused:'',waiting:['line-f'],heard:'line-e',quiet:true},'the reply of the chat talked to is over');
 await room.evaluate(id=>window.desktop.invoke('dictationCancel',{id}),third);await until(now=>now.speaking==='line-f'&&!now.quiet,'the next chat\'s reply starting after the Room has listened');
 assert.deepEqual(await room.evaluate(chatId=>window.desktop.invoke('lineDone',{chatId}),other.id),{done:true});await until(now=>!now.speaking&&now.heard[0]==='line-f','the other chat\'s reply ended from the Room');
 assert.deepEqual(await room.evaluate(()=>window.desktop.invoke('lineDone',{chatId:'nobody'})),{done:false});
 // A dictation in a chat's own window does not end its reply: it carries on afterwards (Koan 2026-12-12). But the
 // chat's next reply then takes its place at once (Koan 2026-12-13: the latest one should play).
 assert.deepEqual(await call('lineJoin',{id:'line-g',key:'test:g',pieces:['Slow one.','Slow two.'],voice,chatId:chat.id}),{joined:true});await until(now=>now.speaking==='line-g','the reply to be broken into');
 const fourth=crypto.randomUUID();await call('dictationStart',{id:fourth,chatId:chat.id,language:'en'});assert.deepEqual({paused:(await lineNow()).paused,quiet:(await lineNow()).quiet},{paused:'line-g',quiet:true});
 await call('dictationCancel',{id:fourth});await until(now=>now.speaking==='line-g'&&!now.quiet,'the reply carrying on after the chat\'s own dictation');
 assert.deepEqual(await call('lineJoin',{id:'line-h',key:'test:h',pieces:['Slow one.'],voice,chatId:chat.id}),{joined:true});
 const latest=await lineNow();assert.deepEqual({speaking:latest.speaking,waiting:latest.waiting,older:latest.heard.includes('line-g')},{speaking:'line-h',waiting:[],older:false},'the newer reply plays instead of the one broken into');
 await call('lineSkip');await until(now=>!now.speaking&&now.heard[0]==='line-h','the newer reply skipped');
 await assert.rejects(room.evaluate(chatId=>window.desktop.invoke('roomSend',{id:crypto.randomUUID(),chatId,text:'  '}),chat.id),/Say something to send/);
 // This copy has no model connected, so the message is refused exactly as a typed one is: it went the same way.
 await assert.rejects(room.evaluate(chatId=>window.desktop.invoke('roomSend',{id:crypto.randomUUID(),chatId,text:'Carry on, and tell me when it is done.'}),chat.id),/Connect an available model in Settings to send a message/);
 // Talk with a stand-in microphone: the words heard show on the card of the chat he talks to, and letting go sends
 // them (refused here for want of a model, in words, on the Room's own note; the words then stay on the bar).
 // (Given as text: the test loader wraps named functions and classes in a helper the page does not have.)
 await room.evaluate(`Object.defineProperty(navigator,'mediaDevices',{value:{enumerateDevices:async()=>[],getUserMedia:async()=>({getTracks:()=>[{stop(){}}],getAudioTracks:()=>[{}]})},configurable:true});
  window.AudioContext=class {sampleRate=48000;currentTime=0;destination={};createMediaStreamSource(){return {connect(){}};}createGain(){return {gain:{value:1},connect(){}};}createScriptProcessor(){return {connect(){}};}close(){return Promise.resolve();}resume(){return Promise.resolve();}};`);
 const point=(type:string)=>room.evaluate(type=>{document.querySelector('.room-talk')!.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1}));},type);
 // The Talk bar says who hears him. It is one gesture with no setting, as Video Dancer's Co-Director has it (Koan
 // 2026-12-24): the length of the press is the whole difference between a tap and a hold.
 await tap(mine);await room.locator(mine+'.is-picked').waitFor();
 const barSays=async()=>(await room.locator('.room-talk').innerText()).replace(/\s+/g,' ').trim(),REFUSED='Connect an available model in Settings to send a message.';
 const hear=async(words:string)=>{ears.sockets.at(-1)!.send(JSON.stringify({type:'Results',is_final:true,channel:{alternatives:[{transcript:words}]}}));await room.locator('.is-live',{hasText:words}).first().waitFor();};
 const listens=async(start:()=>Promise<unknown>)=>{const lines=ears.sockets.length;await start();await room.locator('.room-talk.is-on').waitFor();while(ears.sockets.length===lines)await page.waitForTimeout(50);};
 const refused=async(words:string)=>{await room.locator('.room-note.is-error',{hasText:REFUSED}).waitFor({timeout:20000});await room.locator('.room-talk.is-unsent q',{hasText:words}).waitFor();};
 const discard=async()=>{await room.keyboard.press('Escape');await room.locator('.room-talk.is-unsent').waitFor({state:'detached'});};
 assert.equal(await barSays(),'Talk to '+named+' · tap or hold','the bar says who hears him and nothing more (Koan 2026-12-24)');
 // Held: it listens while it is down, and letting go sends at once.
 await listens(()=>point('pointerdown'));await room.locator('.room-talk',{hasText:'let go to send'}).waitFor();
 assert.equal(await stands(mine),'Listening to you');assert.equal(await barSays(),'Talking · let go to send');assert.equal(await room.locator('.room-stop').count(),0,'a hold has no Stop');
 await until(now=>now.quiet,'the line giving way while the Room listens');await hear('Carry on with that.');await capture('#room','room-talking');
 await point('pointerup');await refused('Carry on with that.');
 assert.ok((await barSays()).startsWith('To '+named+':'),await barSays());assert.equal(await stands(mine),'Not sent yet','words that were refused are kept');await capture('#room','room-unsent');
 // The chat that is lit is the one he talks to (Koan 2026-12-24): pressing another while words are kept lights it and
 // the words are now for it. Pressing back takes them back, and Esc discards them.
 await tap(theirs);await room.locator(theirs+'.is-picked').waitFor();await room.locator('.room-talk.is-unsent',{hasText:'To '+otherNamed+':'}).waitFor();
 assert.equal((await room.locator('.room-talk.is-unsent q').innerText()).trim(),'Carry on with that.','the words are kept as they were');
 await tap(mine);await room.locator(mine+'.is-picked').waitFor();await room.locator('.room-talk.is-unsent',{hasText:'To '+named+':'}).waitFor();
 await discard();assert.equal(await room.locator('.room-card.is-talk').count(),0);await until(now=>!now.quiet,'the line carrying on after the Room has listened');
 // Tapped: letting go does not end it, and the next tap sends. With the chat open, his words show where its reply's
 // were, marked as his.
 const tapTalk=async()=>{await point('pointerdown');await point('pointerup');};
 await openChat(mine);await listens(tapTalk);await room.locator('.room-stage.is-talk').waitFor();
 assert.equal((await room.locator('.room-who small').innerText()).trim().toLowerCase(),'you, to');assert.equal(await room.locator('.room-who h2').innerText(),named,'the chat stays where it was');
 await page.waitForTimeout(600);assert.match(await barSays(),/^Listening · tap to send/,'letting go does not end it');
 await hear('And one more thing.');assert.equal((await room.locator('.room-mine b').innerText()).trim().toLowerCase(),'you');await capture('#room','room-talking-open');
 await tapTalk();await refused('And one more thing.');await discard();
 assert.deepEqual([await room.locator('.room-stage.is-talk').count(),await room.locator('.room-stage').count()],[0,1],'Esc discarded the words, not the open chat');
 // Stop ends a tapped recording and keeps the words, unsent; Send then sends them.
 await listens(tapTalk);await hear('Keep this one.');
 await tap('.room-stop');await room.locator('.room-talk.is-unsent q',{hasText:'Keep this one.'}).waitFor({timeout:20000});await page.waitForTimeout(300);assert.equal(await room.locator('.room-note.is-error').count(),0,'Stop sends nothing');
 // Words kept on the bar can be added to, as the Co-Director's box keeps what Stop left in it: Talk (here Space)
 // listens again and puts what he says after them, and Esc then throws away only what was added.
 await listens(()=>room.keyboard.press(' '));await hear('And this.');assert.equal((await room.locator('.room-said.is-live').innerText()).trim(),'Keep this one. And this.');
 await room.keyboard.press('Escape');await room.locator('.room-note',{hasText:'What you said before is still here.'}).waitFor();assert.equal((await room.locator('.room-talk.is-unsent q').innerText()).trim(),'Keep this one.');
 // Say more, beside the kept words, is the same gesture. What was pressed is gone once it listens, so the letting go
 // is heard by the window.
 const lift=()=>room.evaluate(()=>{window.dispatchEvent(new PointerEvent('pointerup',{button:0,pointerId:1}));});
 await listens(async()=>{await room.evaluate(()=>{document.querySelector('.room-more-words')!.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1}));});await lift();});
 await page.waitForTimeout(600);assert.match(await barSays(),/tap to send/,'a tap on Say more listens until the next tap');
 await hear('And that.');await tap('.room-stop');await room.locator('.room-talk.is-unsent q',{hasText:'Keep this one. And that.'}).waitFor({timeout:20000});
 await tap('.room-talk.is-unsent button:last-of-type');await refused('Keep this one. And that.');await discard();
 // A hold let go anywhere sends: the pointer may have left the bar. While it listens the bar draws his voice.
 await listens(()=>point('pointerdown'));await room.locator('.room-talk',{hasText:'let go to send'}).waitFor();await hear('Let go elsewhere.');
 assert.equal(await room.locator('.room-talk .dictation-waves').count(),1,'his voice shows on the bar');
 await lift();await refused('Let go elsewhere.');await discard();
 // A hold the window lost sight of (it lost the focus, so the letting go may never be seen) becomes a tap: it listens
 // on, with Stop, and sends nothing by itself.
 await listens(()=>point('pointerdown'));await room.locator('.room-talk',{hasText:'let go to send'}).waitFor();
 await room.evaluate(()=>{window.dispatchEvent(new Event('blur'));});await room.locator('.room-talk',{hasText:'tap to send'}).waitFor();await room.locator('.room-stop').waitFor();
 await lift();await page.waitForTimeout(500);assert.match(await barSays(),/tap to send/,'letting go then ends nothing');
 await room.keyboard.press('Escape');await room.locator('.room-note',{hasText:'Cancelled. Nothing was sent.'}).waitFor();await room.locator('.room-talk.is-on').waitFor({state:'detached'});
 // A right-click on the Talk bar: the microphone and the language it listens in, the app's own, so the message box
 // listens the same way.
 await rightClick('.room-talk');const micMenu=room.locator('.kit-menu[role=menu][aria-label="The microphone Talk listens on"]');await micMenu.waitFor();
 assert.deepEqual(await micMenu.locator('[role=menuitem]').evaluateAll(rows=>rows.map(row=>row.getAttribute('aria-label'))),['Microphone','Language']);
 await tap('.kit-menu [aria-label=Language]');await tap('.kit-menu [aria-label=Japanese]');await room.locator('.room-note',{hasText:'Talk listens for Japanese.'}).waitFor();await micMenu.waitFor({state:'detached'});
 assert.deepEqual([await room.evaluate(()=>localStorage.getItem('dictation-language')),await page.evaluate(()=>localStorage.getItem('dictation-language'))],['ja','ja'],'one choice for every window');
 await room.evaluate(()=>localStorage.removeItem('dictation-language'));
 // Space and Ctrl+D are the same gesture; Esc throws away what is being said.
 for(const keys of [[' '],['Control','d']]){
  const down=async()=>{for(const key of keys)await room.keyboard.down(key);},up=async()=>{for(const key of [...keys].reverse())await room.keyboard.up(key);};
  await listens(down);await room.locator('.room-talk',{hasText:'let go to send'}).waitFor();await hear('Held on '+keys.join('+')+'.');await up();await refused('Held on');await discard();
  await listens(async()=>{await down();await up();});await page.waitForTimeout(600);assert.match(await barSays(),/tap to send/);
  await room.keyboard.press('Escape');await room.locator('.room-note',{hasText:'Cancelled. Nothing was sent.'}).waitFor();await room.locator('.room-talk.is-on').waitFor({state:'detached'});
 }
 assert.equal(await room.locator('.room-stage').count(),1);await until(now=>!now.quiet,'the line carrying on after the words were thrown away');await toTable();
 // Dragging a card (Koan 2026-12-22). Dropped at another card's edge it takes that seat and holds it, while the other
 // cards are sorted round it (Koan 2026-12-28).
 const order=()=>room.locator('.room-card').evaluateAll(cards=>cards.map(each=>each.getAttribute('data-chat-id')));
 const drag=(from:string,to:string,part:number)=>room.evaluate(async([from,to,part])=>{
  const start=document.querySelector(from as string)!,a=start.getBoundingClientRect(),b=document.querySelector(to as string)!.getBoundingClientRect(),x0=a.left+a.width/2,y0=a.top+20,x1=b.left+b.width*(part as number),y1=b.top+b.height/2;
  for(const [target,type,x,y] of [[start,'pointerdown',x0,y0],[window,'pointermove',x0+20,y0+20],[window,'pointermove',x1,y1]] as [EventTarget,string,number,number][])target.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1,clientX:x,clientY:y}));
  await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(null))));
  const seen={ghost:document.querySelector('.room-ghost')?.textContent||'',over:document.querySelector(to as string)!.className,words:document.querySelector('.room-drop')?.textContent||''};
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,button:0,pointerId:1,clientX:x1,clientY:y1}));return seen;
 },[from,to,part]);
 const [firstSeat,secondSeat]=await order(),seatOf=(id:string|null)=>'.room-card[data-chat-id="'+id+'"]';
 const moved=await drag(seatOf(firstSeat),seatOf(secondSeat),.9);assert.ok(moved.ghost&&/is-drop-after/.test(moved.over)&&!moved.words,JSON.stringify(moved));
 for(let n=0;n<100&&(await order())[0]!==secondSeat;n++)await page.waitForTimeout(50);assert.deepEqual(await order(),[secondSeat,firstSeat]);
 for(let n=0;n<100&&!(await places()).places.held.length;n++)await page.waitForTimeout(50);assert.deepEqual((await places()).places.held,[{id:firstSeat,seat:1}],'the card that was moved holds its seat');
 assert.deepEqual(await room.locator('.room-card kbd').allInnerTexts(),['1','2'],'the keys follow the seats');
 // Dropped on a card, that chat is to read the dragged one: the Talk bar says so until he has said what for, and what
 // he says goes with a line that names the other chat. It can be taken off again.
 const onto=await drag(mine,theirs,.5);assert.ok(/is-drop-on/.test(onto.over)&&onto.words.startsWith('Let '+otherNamed+' read '+named),JSON.stringify(onto));
 const chip=room.locator('.room-talk .room-chip');await chip.waitFor();assert.ok((await chip.innerText()).includes(named));await room.locator(theirs+'.is-picked').waitFor();
 assert.ok((await barSays()).includes('Tell '+otherNamed+' · tap or hold'),await barSays());assert.deepEqual(await order(),[secondSeat,firstSeat],'dropping one on another moves no seat');
 await capture('#room','room-attached');
 await tap('.room-talk .room-chip button');await chip.waitFor({state:'detached'});assert.ok((await barSays()).startsWith('Talk to '+otherNamed),await barSays());
 await assert.rejects(room.evaluate(([chatId,read])=>window.desktop.invoke('roomSend',{id:crypto.randomUUID(),chatId,text:'Use what it found.',read}),[chat.id,other.id]),/Connect an available model in Settings to send a message/,'with a chat to read it goes the same way');
 await assert.rejects(room.evaluate(chatId=>window.desktop.invoke('roomSend',{id:crypto.randomUUID(),chatId,text:'Use what it found.',read:chatId}),chat.id),/Choose another chat to read/);
 await assert.rejects(room.evaluate(chatId=>window.desktop.invoke('roomSend',{id:crypto.randomUUID(),chatId,text:'Use what it found.',read:'nobody'}),chat.id),/Choose a chat in the Room/);
 // A seated chat's finished reply puts its hand up from the Room, whichever window shows the chat (Koan 2026-12-28:
 // only a chat open in a window, with Speak replies on, ever did), and once. The line is held meanwhile, so nothing
 // is read here.
 const wasHeld=(await lineNow()).held;await call('lineHold',{on:true});
 const hand=(chatId:string,turnId:string)=>room.evaluate(([chatId,turnId])=>window.desktop.invoke('roomHand',{chatId,turnId}),[chatId,turnId]);
 assert.deepEqual(await hand(other.id,turn.id),{joined:false},'a message of another chat');
 assert.deepEqual(await hand(other.id,otherTurn.id),{joined:true});assert.ok((await lineNow()).waiting.includes(otherTurn.id),JSON.stringify(await lineNow()));
 await room.locator(theirs+'.is-waiting').waitFor();assert.equal(await stands(theirs),'Hand up');
 assert.deepEqual(await hand(other.id,otherTurn.id),{joined:false},'a reply puts its hand up once');
 await assert.rejects(hand('nobody',otherTurn.id),/Choose a chat in the Room/);
 // A removed chat is not read aloud, so its reply does not wait in the line on no card (it held the line up there).
 // Bring back, in the Room's own menu, returns it, kept, without another chat leaving for it.
 assert.deepEqual((await places()).removed.map((row:any)=>row.id),[spare]);
 assert.deepEqual(await call('lineJoin',{id:'line-out',key:'test:out',pieces:['Hello.'],voice,chatId:spare}),{joined:false},'the reply of a chat taken out');
 assert.ok(!(await lineNow()).waiting.includes('line-out'));
 await tap('.room-more');await roomMenu.locator('button[aria-label="Bring back"]').waitFor();await room.keyboard.press('Escape');await roomMenu.waitFor({state:'detached'});
 await room.evaluate(chatId=>window.desktop.invoke('roomArrange',{action:'return',chatId}),spare);await room.locator(spareCard).waitFor();
 assert.deepEqual([(await places()).removed.length,(await places()).places.kept],[0,[spare]]);
 await assert.rejects(room.evaluate(chatId=>window.desktop.invoke('roomArrange',{action:'return',chatId}),spare),/in the Room already/);
 // A seat is held until the card is let go; then it is sorted with the others again.
 await room.evaluate(chatId=>window.desktop.invoke('roomArrange',{action:'seat',chatId,seat:0,from:2}),spare);
 for(let n=0;n<100&&(await order())[0]!==spare;n++)await page.waitForTimeout(50);assert.equal((await order())[0],spare,'a card that holds seat 1 stands before the one with its hand up');
 await assert.rejects(room.evaluate(chatId=>window.desktop.invoke('roomArrange',{action:'seat',chatId,seat:-1}),spare),/Choose a seat/);
 await room.evaluate(chatId=>window.desktop.invoke('roomArrange',{action:'free',chatId}),spare);
 for(let n=0;n<100&&(await places()).places.held.some((row:any)=>row.id===spare);n++)await page.waitForTimeout(50);
 assert.deepEqual((await places()).places.held,[{id:firstSeat,seat:1}],'let go, it holds no seat; the card that was dragged still holds its own');
 await room.evaluate(chatId=>window.desktop.invoke('lineDone',{chatId}),other.id);if(!wasHeld)await call('lineHold',{on:false});
 // A look at a full wall (made-up chats, shown to this window only): every way a card can stand, dark and light, then
 // a chat stopped on him open beside the wall. A card the Room was not given by main cannot answer anything.
 const show=(channel:string,payload:any)=>instance.evaluate(({BrowserWindow},[channel,payload])=>{BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('#room'))!.webContents.send(channel as string,payload);},[channel,payload]);
 const real=(await room.evaluate(()=>window.desktop.invoke('roomState'))).room,nowAt=Date.now(),ago=(minutes:number)=>nowAt-minutes*60000,seat=(id:string,title:string,app:string,state:string,more:any={})=>({id,title,app,voice:'Heart',state,models:[],picker:'Jev',...more});
 const allow=[{label:'Allow once',value:'once'},{label:'Deny',value:'deny'}];
 const wall=[
  seat('made-ask','Release 2.4','Packager','needs',{head:'The tests pass on all three machines.',asked:{text:'Ship 2.4 when the tests pass.',at:ago(22)},ask:{id:'made-approval',kind:'command',text:'Build the installer and sign it.',command:'npm run release -- --sign',directory:'C:/work/packager',options:allow,since:ago(6)}}),
  seat('made-question','Card layout','Gallery','needs',{head:'Both layouts are drawn.',asked:{text:'Try the cards on either side.',at:ago(40)},ask:{id:'made-question-ask',kind:'question',text:'Should the cards sit on the right or the left?',options:[{label:'Right',value:'Right (Recommended)'},{label:'Left',value:'Left'}],since:ago(2)}}),
  seat('made-working','Timeline panes','Frame Studio','working',{since:ago(14),doing:'Edit timeline.tsx',said:{text:'Moving the timeline into its own pane now.',turnId:'made-turn'},asked:{text:'Give the timeline its own pane and keep the clips where they are.',at:ago(14)},agents:[{name:'Layout reviewer',step:'Read pane-tree.ts',since:ago(9)},{name:'Test runner',step:'Waiting for approval',since:ago(3),waiting:true}]}),
  seat('made-speaking','Upload test','Frame Studio','quiet',{head:'All 212 tests pass.',asked:{text:'Fix the flaky upload test.',at:ago(31)}}),
  seat('made-hand','Price table','Shop','quiet',{head:'The price table now reads the currency from the shop\'s settings instead of the browser. Three pages used the old way; all three are changed, and the totals in the basket match the ones on the invoice again, as shop.example shows.',links:[{text:'shop.example',url:'https://shop.example/prices'}],asked:{text:'Why are the totals off by a cent on https://shop.example/basket?',at:ago(55)}}),
  seat('made-busy','Search index','Shop','working',{since:ago(1),doing:'Run the indexer',asked:{text:'Rebuild the search index and tell me how long it takes.',at:ago(1)}}),
  seat(chat.id,named,'','quiet',{head:'Done. The update is out. Two things are still open.',face:{turnId:turn.id,href:'shot.png',more:['page.html']},asked:{text:'How did it go?',at:ago(90)}}),
  seat('made-quiet','Old notes','','quiet',{}),
 ];
 const madeRow=(id:string,chatId:string,title:string,app:string,more:any={})=>({id,chatId,title,app,pieces:2,pictures:0,...more});
 await show('voice-line',{speaking:{...madeRow('made-line','made-speaking','Upload test','Frame Studio'),turnId:'',text:['All 212 tests pass.','The upload test waited on a file that was still open.'],piece:0,shown:[]},paused:null,waiting:[madeRow('made-wait','made-hand','Price table','Shop',{at:ago(4)})],aside:[],heard:[],held:false,quiet:false,turns:true,rate:1});
 await show('state',{room:{...real,chats:wall,places:{...real.places,kept:['made-ask'],muted:['made-hand']}}});
 // What a chat's last reply has for him to look at floats off its card's corner (Koan 2027-01-02): a picture and a
 // page are two leaves with the count 2, inside the card, under its words.
 const pile=seatOf(chat.id)+' .room-card-look .room-stack.is-card';
 await room.locator('.room-card').nth(7).waitFor();await room.locator(pile+' .room-leaf img').waitFor();await room.waitForFunction(()=>(document.querySelector('.room-stack.is-card img') as HTMLImageElement).naturalWidth>0);
 await room.locator(pile+' .room-pic-page iframe').waitFor({state:'attached'});
 assert.deepEqual([await room.locator('.room-stack').count(),await room.locator(pile+' .room-leaf').count(),await room.locator(pile+'>i').innerText()],[1,2,'2'],'only the chat with something to look at has a stack');
 assert.ok(await room.locator(pile).evaluate(part=>{const a=part.getBoundingClientRect(),card=part.closest('.room-card')!,b=card.getBoundingClientRect(),words=card.querySelector('.room-fit')!.getBoundingClientRect(),foot=card.querySelector('.room-card-foot')!.getBoundingClientRect();return a.height>=35&&a.height<=105&&Math.abs(a.width-a.height*1.6)<1&&a.right<b.right&&a.top>=words.bottom&&a.bottom<=foot.top;}),'the stack sits between the card\'s words and its foot');
 // A press of it is not a press of the card: it opens large over every card, the first of the two. Next shows the
 // page. Approve tells the chat, and only what was sent is approved: with no model to send to, it stays in the stack.
 await tap(pile);await room.locator('.room-call>.room-large img').waitFor();assert.equal(await room.locator('.room-stage').count(),0);
 assert.match(await room.locator('.room-large figcaption').innerText(),/shot\.png · 1 of 2$/);
 assert.deepEqual((await room.locator('.room-large-tools .room-button').allInnerTexts()).map(word=>word.trim()),['Approve','Ask for changes','Talk about it','Next','Open in browser']);
 await capture('#room','room-wall-large');
 await tap('.room-large-tools .room-button:nth-child(4)');await room.locator('.room-large.is-page iframe').waitFor();assert.match(await room.locator('.room-large figcaption').innerText(),/page\.html · 2 of 2$/);
 await room.keyboard.press('ArrowRight');await room.locator('.room-large:not(.is-page) img').waitFor();
 await tap('.room-large-tools .room-yes');await room.locator('.room-note.is-error',{hasText:'Connect an available model'}).waitFor();
 assert.deepEqual([await room.locator('.room-large').count(),await room.locator(pile+'>i').innerText(),await room.evaluate(()=>localStorage.getItem('room-approved'))],[1,'2','[]'],'not sent, so not approved');
 assert.ok(await room.evaluate(()=>{const note=document.querySelector('.room-note')!.getBoundingClientRect(),tools=document.querySelector('.room-large-tools')!.getBoundingClientRect();return tools.bottom<=note.top;}),'the Room\'s note comes up under the answers, not over them');
 await capture('#room','room-wall-large-note');
 await room.keyboard.press('Escape');await room.locator('.room-large').waitFor({state:'detached'});
 assert.deepEqual(Object.fromEntries(await room.locator('.room-card').evaluateAll(cards=>cards.map(each=>[each.getAttribute('data-chat-id')!.replace(/^(?!made-).*$/,'real'),each.className.replace(/room-card|is-picked/g,'').trim().replace(/\s+/g,' ')]))),
  {'made-ask':'is-needs is-ask','made-question':'is-needs is-ask','made-working':'is-working','made-speaking':'is-speaking','made-hand':'is-waiting is-hand','made-busy':'is-working',real:'is-quiet has-look','made-quiet':'is-quiet'});
 // A chat stopped until he answers carries a question mark, one with its hand up the hand (Koan 2027-01-02).
 const drawn=(id:string)=>room.locator('.room-card[data-chat-id="'+id+'"] .room-card-mark .room-pill path').getAttribute('d');
 assert.deepEqual([(await drawn('made-ask'))!.startsWith('M9 9.2'),(await drawn('made-question'))!.startsWith('M9 9.2'),(await drawn('made-hand'))!.startsWith('M7 11')],[true,true,true]);
 // Every web address in the Room is a live link (Koan 2027-01-02). A card shows its reply's address by its site,
 // and the site is the link: a press of it asks for that address and is not a press of the card.
 const site=room.locator(seatOf('made-hand')+' .room-q a.room-link'),pickedNow=()=>room.locator('.room-card.is-picked').getAttribute('data-chat-id');
 assert.deepEqual([await site.innerText(),await site.getAttribute('title')],['shop.example','https://shop.example/prices']);
 const pickedBefore=await pickedNow();await tap(seatOf('made-hand')+' .room-q a.room-link');await room.locator('.room-note.is-error',{hasText:'Choose a chat.'}).waitFor();
 assert.deepEqual([await pickedNow(),await room.locator('.room-stage').count()],[pickedBefore,0],'the link was pressed, not its card');
 // A dimmed card is at full strength under the pointer (Koan 2027-01-02).
 const strength=()=>room.locator(seatOf('made-quiet')+' .room-card-foot').evaluate(part=>getComputedStyle(part).opacity);
 await room.mouse.move(2,2);if(pickedBefore!=='made-quiet')assert.equal(await strength(),'0.55');
 await room.locator(seatOf('made-quiet')+' .room-card-foot').hover();assert.equal(await strength(),'1');await room.mouse.move(2,2);
 assert.equal((await room.locator('.room-summary').innerText()).trim(),'2 waiting on you · 1 with news · Frame Studio speaking');
 // The cards are sorted (Koan 2026-12-28): those stopped on him, the longest first; the one speaking; the hand up;
 // those at work; then the rest. A card he moved holds its seat among them.
 const sortedWall=['made-ask','made-question','made-speaking','made-hand','made-working','made-busy',chat.id,'made-quiet'].filter(id=>!real.places.held.some((row:any)=>row.id===id));
 for(const row of [...real.places.held].sort((a:any,b:any)=>a.seat-b.seat))if(wall.some(each=>each.id===row.id))sortedWall.splice(row.seat,0,row.id);
 assert.deepEqual(await order(),sortedWall);
 assert.deepEqual(await room.locator(seatOf('made-ask')+' .room-answer').allInnerTexts(),['Allow once','Deny']);assert.match(await room.locator(seatOf('made-ask')+' .room-command').innerText(),/^npm run release -- --sign\s+in C:\/work\/packager$/);
 assert.deepEqual(await room.locator(seatOf('made-working')+' .room-agents li').evaluateAll(rows=>rows.map(row=>[row.querySelector('b')!.textContent,row.className])),[['Layout reviewer',''],['Test runner','is-waiting']]);
 // Two ways to set a sentence: a short one stands in the middle as a quote, all quotes one size; a long one is
 // ordinary text from the top left. No card is wider than the wall.
 const set=await room.locator('.room-card').evaluateAll(cards=>cards.map(each=>{const fit=each.querySelector('.room-fit') as HTMLElement,words=fit.firstElementChild as HTMLElement;return {id:each.getAttribute('data-chat-id'),quote:fit.dataset.quote==='1',size:getComputedStyle(words).fontSize,inside:each.getBoundingClientRect().right<=innerWidth+1&&each.scrollWidth<=each.clientWidth+1};}));
 assert.ok(set.every(each=>each.inside),'every card fits: '+JSON.stringify(set));
 const quoted=set.filter(each=>each.quote);assert.ok(quoted.some(each=>each.id==='made-quiet')&&!set.find(each=>each.id==='made-hand')!.quote&&!set.find(each=>each.id==='made-ask')!.quote,JSON.stringify(set));
 assert.equal(new Set(quoted.map(each=>each.size)).size,1,'every quote is one size: '+JSON.stringify(set));assert.equal(new Set(set.filter(each=>!each.quote).map(each=>each.size)).size,1,'ordinary text is one size: '+JSON.stringify(set));
 await capture('#room','room-wall-full');await room.evaluate(()=>{document.documentElement.dataset.theme='light';});await capture('#room','room-wall-full-light');
 await openChat(seatOf('made-ask'));await room.locator('.room-stage.is-ask .room-ask').waitFor();await capture('#room','room-ask-light');await room.evaluate(()=>{document.documentElement.dataset.theme='dark';});await capture('#room','room-ask');
 // Beside an open chat, a chat with something to look at carries its stack small, after the end of its line. A press
 // of it shows it large over the stage, and the chat that was open stays open.
 const small=seatOf(chat.id)+'.has-look>.room-stack.is-side';await room.locator(small+' .room-leaf img').waitFor();
 const smallAt=await room.locator(small).evaluate(part=>{const a=part.getBoundingClientRect(),card=part.closest('.room-card')!,b=card.getBoundingClientRect(),line=card.querySelector('.room-card-line')!;return {width:a.width,height:a.height,inside:a.right<b.right&&a.bottom<b.bottom&&a.top>b.top,after:line.getBoundingClientRect().right-parseFloat(getComputedStyle(line).paddingRight)<=a.left};});
 assert.deepEqual(smallAt,{width:56,height:35,inside:true,after:true},'56 by 35 in its card, and the line ends before it');
 assert.deepEqual([await room.locator('.room-stack.is-side').count(),await room.locator(small+'>i').innerText()],[1,'2']);
 await tap(small);await room.locator('.room-stage>.room-large img').waitFor();assert.match(await room.locator('.room-large figcaption').innerText(),/shot\.png · 1 of 2$/);
 assert.equal(await room.locator(seatOf('made-ask')+'.is-open').count(),1);await capture('#room','room-side-large');
 await room.keyboard.press('Escape');await room.locator('.room-large').waitFor({state:'detached'});await room.locator('.room-stage.is-ask').waitFor();
 await tap('.room-stage .room-answer');await room.locator('.room-note.is-error',{hasText:'Choose a chat in the Room.'}).waitFor();
 // The address in what he last said to the open chat is a link too.
 await openChat(seatOf('made-hand'));const said=room.locator('.room-stage .room-you a.room-link');await said.waitFor();
 assert.deepEqual([await said.innerText(),await said.getAttribute('title'),(await room.locator('.room-stage .room-you').innerText()).endsWith('?')],['https://shop.example/basket','https://shop.example/basket',true]);
 await openChat(seatOf('made-working'));await room.locator('.room-stage .room-agent').nth(1).waitFor();assert.equal(await room.locator('.room-stage .room-agent.is-waiting b').innerText(),'Test runner');await capture('#room','room-working');
 await instance.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('#room'))!.setSize(760,560);});await page.waitForTimeout(300);
 assert.ok(await room.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'nothing runs off the side at the narrowest width');await capture('#room','room-narrow');
 await toTable();await capture('#room','room-wall-narrow');
 const roomClosed=room.waitForEvent('close');await room.getByLabel('Close window',{exact:true}).click();await roomClosed;
 await call('listeningDisconnect',{engine:'deepgram'});
 const closed=voices.waitForEvent('close');await voices.getByLabel('Close window',{exact:true}).click();await closed;

 // The setup wizard: the same card as its Voice step, and its row in the Summary.
 await call('wizardOpen');const wizard=page.getByRole('dialog',{name:'Setup',exact:true});await wizard.waitFor();
 const at=(step:string)=>wizard.locator('.wizard-steps [aria-current]').filter({hasText:step}).waitFor(),press=(name:string)=>wizard.getByRole('button',{name,exact:true}).click();
 for(const step of ['Suppliers','Claude Code','Jev','Listening']){await at(step);await press('Skip');}
 await at('Voice');await wizard.locator('[data-reply-engine="zonos"] summary [role=status]').filter({hasText:'In use'}).waitFor();await capture('index.html','wizard-voice-zonos');
 for(const step of ['Voice','About you','Start with Windows','Remote','Share with clients']){await at(step);await press('Skip');}
 await at('Summary');
 const summary=await wizard.locator('.wizard-summary li').evaluateAll(items=>items.map(item=>[item.querySelector('strong')!.textContent,item.getAttribute('data-outcome'),item.querySelector('.hint')!.textContent]));
 assert.deepEqual(summary.find(row=>row[0]==='Voice'),['Voice','connected','Zonos 3 Mini, online · Rupert']);
 await press('Finish');

 assert.deepEqual(errors,[]);assert.equal(await instance.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(w=>w.isVisible())),false);
 assert.ok(seen.every(request=>request.method==='GET'?request.url==='/api/v1/models':request.url==='/api/v1/audio/speech'),'nothing else was asked of Zyphra');
 await call('voicesZonosDisconnect');assert.equal((await call('state')).voices.engine,'');
 await fs.writeFile(path.join(data,'verified.json'),JSON.stringify({list:true,keyTriedOnModelList:true,refusedKey:true,keyNotInWindow:true,engineInUse:true,disconnect:true,zonosVoice:true,onePieceAtATime:true,firstSentenceAlone:true,rate24k:true,refusalInWords:true,listen:true,voicesWindowAsksOnce:true,oneLineAcrossWindows:true,givesWayToDictation:true,holdAndSkip:true,room:true,roomPictures:true,roomTalk:true,readInTurn:true,wizardStep:true,narrow:true},null,2));
 console.log('PASS zonos: the Reply voice list, the Zyphra key, the Zonos voice, replies read through the stand-in, the Voices window, one line of voices across windows, the Room and the wizard step');console.log(data);
}catch(error){await capture('index.html','failure').catch(()=>{});await capture('#voices','failure-voices').catch(()=>{});console.log(data);throw error;}
finally{
 await instance.evaluate(({app})=>app.quit()).catch(()=>{});await instance.close().catch(()=>{});zyphra.close();for(const ws of ears.sockets)ws.terminate();ears.server.close();
 for(const name of ['encryption','zyphra','deepgram'])try{execFileSync(path.join(root,'runtime/python/cpython-3.12.10-windows-x86_64-none/python.exe'),['-c',"import sys;sys.path.insert(0,'backend');import windows_credentials as v;v.delete(sys.argv[1])",'Trismegistus/Test/'+path.basename(data)+'/'+name],{cwd:root,windowsHide:true,stdio:'ignore'});}catch{/* never saved */}
}
