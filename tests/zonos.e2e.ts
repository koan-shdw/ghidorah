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
import type {Turn} from '../app/types';
import {pollState} from './fixtures/poll-state';

const root=process.cwd(),data=await fs.mkdtemp(path.join(root,'work/zonos-')),folder=await fs.mkdtemp(path.join(os.tmpdir(),'tris-zonos-'));
const store=new Store(path.join(data,'chat.sqlite')),project=store.project(folder),chat=store.chat(project.id),turn=store.accept(crypto.randomUUID(),chat.id,'How did it go?');
store.update<Turn>('turn',turn.id,{text:'Done. The update is out.\n\nTwo things are still open.',status:'completed'});
// A second chat, so the Room has another to turn to.
const other=store.chat(project.id),otherTurn=store.accept(crypto.randomUUID(),other.id,'What is next?');
store.update<Turn>('turn',otherTurn.id,{text:'Nothing yet.',status:'completed'});store.db.close();
// A picture in the chat's working folder, for a reply that shows one (the Room).
await fs.copyFile(path.join(root,'assets/icon.png'),path.join(folder,'shot.png'));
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
 assert.equal(await card.locator('small').innerText(),'Heard');assert.equal(await room.locator(theirs).locator('small').innerText(),'Quiet');assert.equal((await card.locator('.room-card-pics').innerText()).trim(),'1','the tile says how many pictures the reply holds');
 // Always on top: a pin in the title bar; the window obeys it.
 const onTop=()=>instance.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('#room'))!.isAlwaysOnTop());
 assert.equal(await onTop(),false);await tap('.room-pin');await room.locator('.room-pin[aria-pressed=true]').waitFor();assert.equal(await onTop(),true);
 await tap('.room-pin');await room.locator('.room-pin[aria-pressed=false]').waitFor();assert.equal(await onTop(),false);
 const bar=await room.evaluate(()=>({width:innerWidth,parts:[...document.querySelectorAll('.room-window>.titlebar>*,.room-window>.titlebar>.window-actions>*')].map(part=>{const box=part.getBoundingClientRect();return [part.className||part.getAttribute('aria-label'),Math.round(box.left),Math.round(box.right)];})}));
 assert.ok(bar.parts.every(part=>(part[2] as number)<=bar.width),'the title bar keeps its switch and buttons inside the window: '+JSON.stringify(bar));
 const reach=(name:string)=>bar.parts.find(part=>String(part[0]).includes(name))!;
 assert.ok((reach('kit-switch')[2] as number)<=(reach('Minimize')[1] as number)&&(reach('kit-switch')[2] as number)-(reach('kit-switch')[1] as number)>80,'the Read in turn switch shows whole, beside the window buttons: '+JSON.stringify(bar));
 await assert.rejects(room.evaluate(()=>window.desktop.invoke('state')),/Request refused/,'the Room may ask only for its own actions');
 await assert.rejects(room.evaluate(()=>window.desktop.invoke('voicesSave',{})),/Request refused/);
 // Pressing a chat whose reply has been heard picks it and reads nothing. Play again reads that reply from its start,
 // in the window it came from. The Room shows its words lit piece by piece, and its picture under them.
 await tap(mine);await room.locator(mine+'.is-picked').waitFor();await page.waitForTimeout(400);assert.equal((await lineNow()).speaking,'','a heard reply is not read again by a press');
 await tap('.room-again');await until(now=>now.speaking==='line-a','the heard reply read again by Play again');
 await room.locator('.room-stage.is-speaking').waitFor();assert.equal(await room.locator('.room-who h2').innerText(),named);
 assert.match(await room.locator('.room-read span.on').innerText(),/^Slow one\./);assert.equal(await room.locator('.room-read span.on .room-mark').count(),1,'a mark sits in the words where the picture is spoken of');
 assert.equal(await card.locator('small').innerText(),'Speaking');assert.match(await room.locator('.room-summary').innerText(),/speaking/);
 const shot=room.locator('.room-pics .room-pic img');await shot.waitFor();assert.match((await shot.getAttribute('src'))!,/^tris-inline:\/\/[^/]+\/shot\.png$/);
 await room.waitForFunction(()=>(document.querySelector('.room-pics .room-pic img') as HTMLImageElement).naturalWidth>0);
 assert.equal(await room.locator('.room-pic.is-lit').count(),1,'the picture the voice has reached is lit');
 await tap('.room-pics .room-pic');await room.locator('.room-large img').waitFor();assert.match(await room.locator('.room-large figcaption').innerText(),/shot\.png · 1 of 1/);
 await tap('.room-large');assert.equal(await room.locator('.room-large').count(),0);
 await capture('#room','room-speaking');
 // Hold the line from the Room: the reply stays on the stage, paused; Carry on reads on; Skip ends it.
 const holdButton=room.locator('.room-button.is-fixed'),holdWidth=(await holdButton.boundingBox())!.width;
 await tap('.room-button.is-fixed');await room.locator('.room-stage.is-paused').waitFor();assert.equal((await holdButton.innerText()).trim(),'Carry on');
 assert.equal((await holdButton.boundingBox())!.width,holdWidth,'Hold the line and Carry on are one width');assert.equal((await lineNow()).held,true);
 await tap('.room-button.is-fixed');await room.locator('.room-stage.is-speaking').waitFor();
 await tap('.room-tools .room-button:not(.is-fixed)');await until(now=>!now.speaking,'the reply skipped from the Room');assert.equal(await room.locator('.room-read.is-idle').count(),1);
 // Switching chats (Koan 2026-12-12). Pressing another chat stops whoever is speaking, who is set aside half heard and
 // does not start again by itself. Pressing its chat again picks up in the part it was left in; Play again starts over.
 assert.deepEqual(await call('lineJoin',{id:'line-d',key:'test:d',pieces:['Slow one.','Slow two.','Slow three.'],voice,chatId:chat.id}),{joined:true});
 for(let n=0;n<400&&(await call('lineState')).speaking?.piece!==1;n++)await page.waitForTimeout(50);   // the first part is eight seconds long
 assert.equal((await call('lineState')).speaking.piece,1,'the first part has been heard');
 await tap(theirs);await until(now=>!now.speaking,'the voice stopped by turning to another chat');
 assert.deepEqual((await call('lineState')).aside.map((row:any)=>row.id),['line-d']);
 await room.locator(mine+'.is-aside').waitFor();assert.equal(await card.locator('small').innerText(),'Half heard');assert.equal(await room.locator('.room-who h2').innerText(),otherNamed,'the chat pressed is the one on the stage');
 await page.waitForTimeout(500);assert.equal((await lineNow()).speaking,'','a reply set aside does not start again by itself');
 const resumedAt=speech().length;await tap(mine);await until(now=>now.speaking==='line-d','the half heard reply picked up');
 while(speech().length===resumedAt)await page.waitForTimeout(50);
 assert.equal(speech()[resumedAt].body.input,'Slow two.','it picks up in the part it was left in');assert.equal((await call('lineState')).speaking.piece,1);
 const againAt=speech().length;await tap('.room-again');while(speech().length===againAt)await page.waitForTimeout(50);
 assert.equal(speech()[againAt].body.input,'Slow one.','Play again starts over');assert.equal((await call('lineState')).speaking.piece,0);
 await call('lineSkip');await until(now=>!now.speaking&&now.heard[0]==='line-d','the reply skipped');
 // Read in turn off: a reply waits until its chat is pressed. The switch is kept.
 await room.evaluate(()=>window.desktop.invoke('lineTurns',{on:false}));
 assert.deepEqual(await call('lineJoin',{id:'line-c',key:'test:c',pieces:['Hello.'],voice,chatId:chat.id}),{joined:true});
 await page.waitForTimeout(300);assert.deepEqual({speaking:(await lineNow()).speaking,waiting:(await lineNow()).waiting},{speaking:'',waiting:['line-c']});
 await room.locator(mine+'.is-waiting').waitFor();assert.equal((await room.locator('.room-badge.is-order').innerText()).trim(),'1');
 await tap(mine);await until(now=>now.heard[0]==='line-c'&&!now.speaking,'the waiting reply read once pressed');
 await room.evaluate(()=>window.desktop.invoke('lineTurns',{on:true}));assert.equal((await call('lineState')).turns,true);
 // Talking from the Room: its dictation takes the floor like any other, and what it sends goes to the chat picked.
 const third=crypto.randomUUID();assert.deepEqual(await room.evaluate(({id,chatId})=>window.desktop.invoke('dictationStart',{id,chatId,language:'en'}),{id:third,chatId:chat.id}),{device:'deepgram'});
 assert.equal((await lineNow()).quiet,true);await room.evaluate(id=>window.desktop.invoke('dictationCancel',{id}),third);assert.equal((await lineNow()).quiet,false);
 await assert.rejects(room.evaluate(chatId=>window.desktop.invoke('roomSend',{id:crypto.randomUUID(),chatId,text:'  '}),chat.id),/Say something to send/);
 // This copy has no model connected, so the message is refused exactly as a typed one is: it went the same way.
 await assert.rejects(room.evaluate(chatId=>window.desktop.invoke('roomSend',{id:crypto.randomUUID(),chatId,text:'Carry on, and tell me when it is done.'}),chat.id),/Connect an available model in Settings to send a message/);
 // Hold Talk with a stand-in microphone: the words heard show on the stage where the reply's were, marked as the
 // owner's, and letting go sends them (refused here for want of a model, in words, on the Room's own note).
 // (Given as text: the test loader wraps named functions and classes in a helper the page does not have.)
 await room.evaluate(`Object.defineProperty(navigator,'mediaDevices',{value:{enumerateDevices:async()=>[],getUserMedia:async()=>({getTracks:()=>[{stop(){}}],getAudioTracks:()=>[{}]})},configurable:true});
  window.AudioContext=class {sampleRate=48000;currentTime=0;destination={};createMediaStreamSource(){return {connect(){}};}createGain(){return {gain:{value:1},connect(){}};}createScriptProcessor(){return {connect(){}};}close(){return Promise.resolve();}resume(){return Promise.resolve();}};`);
 const point=(type:string)=>room.evaluate(type=>{document.querySelector('.room-talk')!.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1}));},type);
 const talkLines=ears.sockets.length;await point('pointerdown');
 await room.locator('.room-stage.is-talk').waitFor();while(ears.sockets.length===talkLines)await page.waitForTimeout(50);
 assert.equal((await room.locator('.room-who small').innerText()).trim().toLowerCase(),'you, to');assert.equal(await room.locator('.room-who h2').innerText(),named,'the chat stays where it was');
 assert.equal(await card.locator('small').innerText(),'Listening to you');assert.match(await room.locator('.room-talk').innerText(),/Talking to/);
 await until(now=>now.quiet,'the line giving way while the Room listens');
 ears.sockets.at(-1)!.send(JSON.stringify({type:'Results',is_final:true,channel:{alternatives:[{transcript:'Carry on with that.'}]}}));
 await room.locator('.room-said',{hasText:'Carry on with that.'}).waitFor();assert.equal((await room.locator('.room-mine b').innerText()).trim().toLowerCase(),'you');
 await capture('#room','room-talking');
 await point('pointerup');await room.locator('.room-note.is-error',{hasText:'Connect an available model in Settings to send a message.'}).waitFor({timeout:20000});
 assert.equal(await room.locator('.room-stage.is-talk').count(),0);await until(now=>!now.quiet,'the line carrying on after the Room has listened');
 const roomClosed=room.waitForEvent('close');await room.getByLabel('Close window',{exact:true}).click();await roomClosed;
 await call('listeningDisconnect',{engine:'deepgram'});
 const closed=voices.waitForEvent('close');await voices.getByLabel('Close window',{exact:true}).click();await closed;

 // The setup wizard: the same card as its Voice step, and its row in the Summary.
 await call('wizardOpen');const wizard=page.getByRole('dialog',{name:'Setup',exact:true});await wizard.waitFor();
 const at=(step:string)=>wizard.locator('.wizard-steps [aria-current]').filter({hasText:step}).waitFor(),press=(name:string)=>wizard.getByRole('button',{name,exact:true}).click();
 for(const step of ['Suppliers','Claude Code','Jev','Listening']){await at(step);await press('Skip');}
 await at('Voice');await wizard.locator('[data-reply-engine="zonos"] summary [role=status]').filter({hasText:'In use'}).waitFor();await capture('index.html','wizard-voice-zonos');
 for(const step of ['Voice','Start with Windows','Remote','Share with clients']){await at(step);await press('Skip');}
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
