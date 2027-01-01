import {_electron as electron} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {Backend,PYTHON} from '../app/backend';
import {speechClip} from './speech-clips';

// Dictation through real local speech packages, the tiny model and Chromium's fake microphone playing a real spoken
// clip: live text while speaking, the microphone beside the send arrow, stopping with it, Esc, Shift+Enter, Ctrl+D,
// hold to talk, Enter and the send arrow sending and closing dictation, and windows that own their dictation. No live
// accounts or physical microphone.
const root=path.resolve('.'),data=await fs.mkdtemp(path.join(root,'work','finish-dictation-')),namespace='Trismegistus/Test/'+path.basename(data);
const host=new Backend(root,data,namespace,()=>{}),clip=await speechClip(path.join(root,'work','test-assets'),'0.wav');
await host.host('initialize');
const instance=await electron.launch({executablePath:process.env.TRISMEGISTUS_EXE,args:[...(process.env.TRISMEGISTUS_EXE?[]:[root]),'--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+clip.file],env:{...process.env,TRISMEGISTUS_TEST_DATA:data,TRISMEGISTUS_TEST_CLAUDE:path.join(root,'tests/fixtures/claude-cli.mjs'),TRISMEGISTUS_TEST_CLAUDE_NODE:process.execPath},timeout:30000});
try{
 const page=await instance.firstWindow();
 const call=(method:string,args:any={})=>page.evaluate(({method,args})=>window.desktop.invoke(method,args),{method,args});
 const wait=async(predicate:(s:any)=>boolean,timeout=90000)=>{const end=Date.now()+timeout;while(Date.now()<end){const s=await call('state');if(predicate(s))return s;await page.waitForTimeout(200);}throw Error('Timed out');};
 await wait(s=>s.claude?.models?.length);await call('wizardFinish');
 const closeSettings=page.getByRole('button',{name:'Close settings',exact:true});if(await closeSettings.isVisible())await closeSettings.click();
 const chatId=await call('newChat');await page.locator('[data-chat-id="'+chatId+'"] .chat-link').click();
 await call('voiceSettings',{sttModel:'tiny'});await page.locator('.rail-settings').click();await page.getByRole('button',{name:'Voice',exact:true}).click();
 await page.getByRole('button',{name:'Install · 78 MB',exact:true}).click();await wait(s=>s.voice.installing||s.voice.ready);
 await assert.rejects(call('remoteInstall'),/current install/);
 await assert.rejects(call('voiceSettings',{sttModel:'small'}),/speech install/);
 const installed=await wait(s=>!s.voice.installing,1200000);assert.equal(installed.voice.ready,true,await page.locator('.voice-settings [role=alert]').textContent().catch(()=>'')||'Speech installation failed.');
 await page.screenshot({path:path.join(data,'speech-installed.png')});await closeSettings.click();
 // Camera access is refused by the app permission handler, even in its trusted renderer.
 assert.equal(await page.evaluate(async()=>{try{const stream=await navigator.mediaDevices.getUserMedia({video:true});stream.getTracks().forEach(t=>t.stop());return false;}catch{return true;}}),true);
 const box=page.getByLabel('Message',{exact:true}),dictate=page.getByRole('button',{name:'Dictate',exact:true}),stop=page.getByRole('button',{name:'Stop dictation',exact:true});
 const value=()=>box.inputValue(),idle=()=>dictate.waitFor({timeout:120000});
 // The waves' canvas has ink on it; pictures go where the desktop test logs stay (a passing run's data folder is deleted).
 const drawn=()=>page.waitForFunction(()=>{const canvas=document.querySelector('.dictation-waves') as HTMLCanvasElement|null;if(!canvas?.width)return false;const pixels=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;for(let i=3;i<pixels.length;i+=4)if(pixels[i])return true;return false;},null,{timeout:30000});
 const pictures=path.join(root,'work','desktop-tests','pictures','finish-dictation');await fs.mkdir(pictures,{recursive:true});
 // The picture takes in the strip above the box too: the line rises over the box's top edge.
 const picture=async(name:string)=>{await page.waitForTimeout(600);const at=(await page.locator('.composer-box:has(.dictation-waves)').boundingBox())!;await page.screenshot({path:path.join(pictures,name+'.png'),clip:{x:at.x-8,y:at.y-24,width:at.width+16,height:at.height+32}});};
 const theme=(name:string)=>page.evaluate(name=>{document.documentElement.dataset.theme=name;},name);
 const heard=(pattern:RegExp)=>page.waitForFunction(source=>new RegExp(source,'i').test((document.querySelector('textarea[aria-label="Message"]') as HTMLTextAreaElement)?.value||''),pattern.source,{timeout:120000});
 // The microphone sits beside the send arrow, and the tick and the ✕ are gone (Koan 2026-11-19).
 await page.locator('.composer-toolbar>.dictation-anchor+.send').waitFor();
 // Tap: the words arrive while the microphone is still listening (live text), then the microphone again keeps them, unsent.
 await box.fill('Keep my typed text.');await box.press('End');
 const started=Date.now();await dictate.click();await stop.waitFor();
 assert.equal(await page.getByRole('button',{name:/^(Finish|Cancel) dictation$/}).count(),0,'no tick or ✕ while listening');
 await heard(/yellow|light|squalid|nightfall|brothels/);assert.equal(await stop.isVisible(),true,'text appears while still listening');const live=Date.now()-started;
 // The waves: bars over the chat's state by default, drawn from the microphone; pictures in the dark and light themes.
 await page.locator('.composer-box.waves-bars .composer-toolbar>.composer-state.is-waves>.dictation-waves.bars').waitFor();await drawn();
 await picture('waves-bars-dark');await theme('light');await picture('waves-bars-light');await theme('dark');
 // The fake microphone loops the clip from wherever it is; listen until the whole phrase has been said.
 await heard(/yellow lamps?/);await heard(/light up/);
 assert.equal(await box.getAttribute('readonly'),'','the box is held while dictating');
 await stop.click();await idle();
 const typed=await value();assert.ok(typed.startsWith('Keep my typed text. '),typed);assert.match(typed.toLowerCase(),/yellow lamps?/,'Clip: '+clip.text);assert.match(typed.toLowerCase(),/light up/);
 await page.screenshot({path:path.join(data,'dictation.png')});
 // Ctrl+D starts in the box you are typing in; Esc cancels and puts the box back. This one shows the line.
 await call('listeningWaves',{style:'line'});await wait(s=>s.voice?.listening?.waves==='line',10000);
 await box.focus();await page.keyboard.press('Control+d');await stop.waitFor();
 await page.waitForFunction(()=>(document.querySelector('textarea[aria-label="Message"]') as HTMLTextAreaElement).placeholder==='Listening...',null,{timeout:30000});
 await page.locator('.composer-box.waves-line>.dictation-waves.line').waitFor();assert.equal(await page.locator('.dictation-waves.bars').count(),0,'one style at a time');await drawn();
 // The line is the box's top edge: its canvas's middle row lies on the box's top border, and at both ends the ink
 // stays on that row (the line meets the outline there, however loud the voice is).
 const ends=await page.evaluate(()=>{const canvas=document.querySelector('.dictation-waves.line') as HTMLCanvasElement,c=canvas.getContext('2d')!,rows:number[]=[];for(const x of [0,canvas.width-1]){const column=c.getImageData(x,0,1,canvas.height).data;for(let y=0;y<canvas.height;y++)if(column[y*4+3])rows.push(Math.abs(y-(canvas.height-1)/2));}const box=canvas.parentElement!.getBoundingClientRect(),own=canvas.getBoundingClientRect();return {inked:rows.length,far:Math.max(...rows),over:own.top+own.height/2-box.top,ratio:devicePixelRatio};});
 assert.ok(ends.inked>0&&ends.far<=2*ends.ratio,'both ends of the line sit on the outline: '+JSON.stringify(ends));assert.equal(ends.over,.5,'the canvas\'s middle row is the box\'s top border');
 await picture('waves-line-dark');await theme('light');await picture('waves-line-light');await theme('dark');
 await call('listeningWaves',{style:'bars'});
 await page.waitForFunction(before=>(document.querySelector('textarea[aria-label="Message"]') as HTMLTextAreaElement).value.length>before.length,typed,{timeout:120000});
 await page.keyboard.press('Escape');await idle();assert.equal(await value(),typed,'Esc puts the box back as it was');
 // Shift+Enter finishes and leaves the words unsent.
 await box.focus();await page.keyboard.press('Control+d');await stop.waitFor();
 await page.waitForFunction(before=>(document.querySelector('textarea[aria-label="Message"]') as HTMLTextAreaElement).value.length>before.length,typed,{timeout:120000});
 await page.keyboard.press('Shift+Enter');await idle();const entered=await value();assert.ok(entered.length>typed.length&&entered.startsWith(typed));
 // Hold to talk: a press held past half a second finishes when let go.
 const mic=await dictate.boundingBox();await page.mouse.move(mic!.x+mic!.width/2,mic!.y+mic!.height/2);
 await page.mouse.down();await stop.waitFor();await page.waitForFunction(before=>(document.querySelector('textarea[aria-label="Message"]') as HTMLTextAreaElement).value.length>before.length,entered,{timeout:120000});
 await page.mouse.up();await idle();assert.ok((await value()).length>entered.length,'letting go of a held press finishes and keeps the words');
 assert.equal((await call('state')).turns.some((turn:any)=>turn.chatId===chatId),false,'stopping with the microphone, Shift+Enter and hold to talk never send');
 // Enter while listening (Koan 2026-11-19): dictation closes, the typed and spoken words go as one message, the box is
 // empty and stays empty. Before, Enter only finished, and the send arrow left dictation on so the words came back.
 const mine=()=>call('state').then((s:any)=>s.turns.filter((turn:any)=>turn.chatId===chatId&&!turn.parentTurnId&&!turn.automatic).sort((a:any,b:any)=>a.created-b.created));
 const empty=async()=>{await page.waitForFunction(()=>(document.querySelector('textarea[aria-label="Message"]') as HTMLTextAreaElement).value==='',null,{timeout:30000});await page.waitForTimeout(2500);assert.equal(await value(),'','sent words do not come back into the box');};
 await call('addModel',{chatId,model:'claude-code:haiku'});await call('modelLock',{chatId,model:'claude-code:haiku'});
 const before=await value();await box.focus();await page.keyboard.press('Control+d');await stop.waitFor();
 await page.waitForFunction(before=>(document.querySelector('textarea[aria-label="Message"]') as HTMLTextAreaElement).value.length>before.length,before,{timeout:120000});
 await page.keyboard.press('Enter');await idle();await wait(s=>s.turns.some((turn:any)=>turn.chatId===chatId),60000);
 const first=(await mine())[0];assert.ok(first.prompt.startsWith(before)&&first.prompt.length>before.length,'Enter sent the typed and the spoken words: '+first.prompt);
 await empty();assert.equal(await stop.count(),0,'dictation is closed after Enter');assert.equal((await mine()).length,1,'one message, sent once');
 // The send arrow while listening does the same, also while the first reply may still be running.
 await box.focus();await page.keyboard.press('Control+d');await stop.waitFor();
 await page.waitForFunction(()=>(document.querySelector('textarea[aria-label="Message"]') as HTMLTextAreaElement).value.trim().length>0,null,{timeout:120000});
 await page.locator('.composer-toolbar>.send').click();await idle();
 await wait(s=>s.turns.filter((turn:any)=>turn.chatId===chatId&&!turn.parentTurnId&&!turn.automatic).length===2,60000);
 const both=await mine();assert.equal(both.length,2,'the send arrow sent the spoken words');assert.ok(both[1].prompt.trim().length>0);
 await empty();assert.equal(await stop.count(),0,'dictation is closed after the send arrow');
 // A window owns its dictation: another chat's window cannot start one here, and an open chat window keeps its own.
 const popupPromise=instance.waitForEvent('window');await call('openChatWindow',{chatId});const popup=await popupPromise;
 await popup.getByRole('button',{name:'Dictate',exact:true}).waitFor();
 await assert.rejects(popup.evaluate(()=>window.desktop.invoke('dictationStart',{id:crypto.randomUUID(),chatId:'another-chat',language:''})),/another chat/);
 await assert.rejects(call('dictationStart',{id:crypto.randomUUID(),chatId,language:''}),/open window/);
 await assert.rejects(call('dictationStart',{id:'not-an-id',chatId:'x',language:''}),/Invalid dictation request/);
 await popup.getByRole('button',{name:'Dictate',exact:true}).click();await popup.getByRole('button',{name:'Stop dictation',exact:true}).waitFor();
 const closed=popup.waitForEvent('close');void popup.evaluate(()=>window.desktop.invoke('window',{action:'close'})).catch(()=>{});await closed;
 console.log('PASS dictation: verified speech install, camera denied, live text while listening (first words after '+live+' ms), Done keeps typed text unsent, Ctrl+D and Esc, Enter, hold to talk, window ownership. Profile: '+data);
}catch(error){const page=instance.windows()[0];if(page){await page.screenshot({path:path.join(data,'failure.png')}).catch(()=>{});await fs.writeFile(path.join(data,'failure.html'),await page.content().catch(()=>''));}console.error('Profile: '+data);throw error;
}finally{
 await instance.close().catch(()=>{});
 const cleanup=spawn(PYTHON,['-c',"import sys;sys.path.insert(0,'backend');import windows_credentials as v;v.delete(sys.argv[1])",namespace+'/encryption'],{windowsHide:true,stdio:'ignore'});await once(cleanup,'close');
}
