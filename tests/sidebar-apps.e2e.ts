// The chat list shows each chat's app: a small copy of the app's tile where the title starts, the chat's state on its
// corner, a faint outline for a chat with no app; and Group by App gives a section per app. A chat belongs to one app.
import {_electron as electron} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {Backend,PYTHON} from '../app/backend';
import {mainWindow,wakeWindows} from './fixtures/poll-state';
const root=process.cwd(),data=await fs.mkdtemp(path.join(root,'work/sidebar-apps-')),folder=await fs.mkdtemp(path.join(os.tmpdir(),'tris-sidebar-apps-')),namespace='Trismegistus/Test/'+path.basename(data),host=new Backend(root,data,namespace,()=>{});
await host.host('initialize');await host.host('save_key',{key:'synthetic-deepseek-regression-credential'});
const fake=spawn(PYTHON,['tests/fake_provider.py'],{windowsHide:true,stdio:'pipe'}),lines=createInterface({input:fake.stdout});const [line]=await once(lines,'line');
const app=await electron.launch({executablePath:process.env.TRISMEGISTUS_EXE,args:process.env.TRISMEGISTUS_EXE?['--hidden']:[root,'--hidden'],env:{...process.env,TRISMEGISTUS_TEST_DATA:data,TRISMEGISTUS_TEST_PROVIDER_URL:JSON.parse(line).url},timeout:30000});
await app.evaluate(({BrowserWindow})=>{BrowserWindow.prototype.show=function(){};BrowserWindow.prototype.focus=function(){};});
try{
 const page=await mainWindow(app);page.setDefaultTimeout(15000);await wakeWindows(app);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const call=(method:string,args:any={})=>page.evaluate(({method,args})=>window.desktop.invoke(method,args),{method,args});
 const wait=async(check:(state:any)=>boolean)=>{const until=Date.now()+90000;while(Date.now()<until){const state=await call('state');if(check(state))return state;await page.waitForTimeout(100);}throw Error('Timed out');};
 await wait(s=>s.backend==='ready');if(await page.getByLabel('Close settings',{exact:true}).count())await page.getByLabel('Close settings',{exact:true}).click();await call('workingFolder',{folder});
 const ids:Record<string,string>={};for(const name of ['Alpha','Bravo','Charlie','Delta']){ids[name]=await call('newChat');await call('sidebarChat',{action:'rename',chatId:ids[name],name});}
 await call('sidebarSettings',{sort:'name',groupBy:'folders'});
 const row=(name:string)=>page.locator('[data-chat-id="'+ids[name]+'"]'),rows=()=>page.locator('.sidebar-chat');
 // No apps yet: the rows are as they were.
 await row('Delta').waitFor();assert.equal(await page.locator('.chat-app').count(),0);
 const icon=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=32;const x=c.getContext('2d')!;x.fillStyle='teal';x.fillRect(0,0,32,32);return c.toDataURL('image/png');});
 const frame=await call('savedAppSave',{name:'Frame Studio',icon,chatIds:[ids.Alpha,ids.Bravo]}),lens=await call('savedAppSave',{name:'Lens',icon:'',chatIds:[ids.Bravo,ids.Charlie]});
 // A picture, initials, and the outline of a chat with no app. Bravo was saved with Lens last, so it left Frame Studio.
 await row('Alpha').locator('.chat-app-icon img').waitFor();assert.equal(await row('Alpha').locator('.chat-app-icon').getAttribute('aria-label'),'Frame Studio');assert.equal(await row('Alpha').locator('.chat-app-more').count(),0);
 await row('Bravo').locator('.chat-app-icon[aria-label="Lens"]').waitFor();assert.equal(await row('Bravo').locator('.chat-app-more').count(),0);
 assert.deepEqual((await call('state')).savedApps.map((a:any)=>a.chatIds),[[ids.Alpha],[ids.Bravo,ids.Charlie]]);
 assert.equal(await row('Charlie').locator('.chat-app-icon').textContent(),'LE');assert.equal(await row('Charlie').locator('.chat-app-icon img').count(),0);
 assert.equal(await row('Delta').locator('.chat-app.none').count(),1);assert.equal(await row('Delta').locator('.chat-app-icon').count(),0);
 const left=(name:string)=>row(name).locator('.sidebar-chat-title').evaluate(node=>Math.round(node.getBoundingClientRect().left));
 const start=await left('Alpha');for(const name of ['Bravo','Charlie','Delta'])assert.equal(await left(name),start,'Every title starts at the same place');
 // The hover card names the chat's app.
 await row('Bravo').locator('.chat-link').hover();const card=page.locator('#sidebar-chat-tooltip');await card.waitFor();assert.match(await card.innerText(),/Lens/);assert.doesNotMatch(await card.innerText(),/Frame Studio/);await page.mouse.move(700,500);
 // A working chat's spinner sits on the icon's corner; with no app it sits inside the outline.
 for(const name of ['Alpha','Delta']){
  await call('modelSelection',{chatId:ids[name],selected:true});const slow=crypto.randomUUID();await call('submit',{id:slow,chatId:ids[name],text:'SLOW_FIXTURE'});await wait(s=>s.turns.find((t:any)=>t.id===slow)?.text.length>10);
  const state=row(name).locator('.chat-app>.chat-state.working');await state.waitFor();assert.equal(await state.evaluate(node=>getComputedStyle(node).position),name==='Alpha'?'absolute':'static');assert.equal(await left(name),start);
  if(name==='Alpha')await fs.writeFile(path.join(data,'rows.png'),await page.locator('.sidebar').screenshot());
  await call('stop',{chatId:ids[name]});await wait(s=>['stopped','interrupted'].includes(s.turns.find((t:any)=>t.id===slow)?.status));
 }
 // Group by App, picked in the filter menu: a section per app in tile order, then No app; rows there keep their mark.
 await page.getByLabel('Sidebar filters',{exact:true}).click();await page.getByLabel('Group chats by',{exact:true}).selectOption('app');await wait(s=>s.sidebar.preferences.groupBy==='app');await page.getByLabel('Sidebar filters',{exact:true}).click();
 const sections=()=>page.locator('.projects>.sidebar-section:not(.sidebar-pinned)').evaluateAll(nodes=>nodes.map(node=>({label:node.querySelector('.folder-name')?.textContent,count:node.querySelector('.group-label small')?.textContent,mark:!!node.querySelector('.group-label .chat-app-icon'),rows:[...node.querySelectorAll('.sidebar-chat-title')].map(t=>t.textContent),marks:[...node.querySelectorAll('.sidebar-chat .chat-app')].map(a=>a.querySelector('.chat-app-icon')?.getAttribute('aria-label')||'none')})));
 await page.locator('.app-label').first().waitFor();
 assert.deepEqual(await sections(),[{label:'Frame Studio',count:'1',mark:true,rows:['Alpha'],marks:['Frame Studio']},{label:'Lens',count:'2',mark:true,rows:['Bravo','Charlie'],marks:['Lens','Lens']},{label:'No app',count:'1',mark:false,rows:['Delta'],marks:['none']}]);
 await fs.writeFile(path.join(data,'by-app.png'),await page.locator('.sidebar').screenshot());
 // A pinned chat keeps its mark; selecting a range still follows the list's order.
 await call('sidebarChat',{action:'pin',chatId:ids.Charlie,pinned:true});await page.locator('.sidebar-pinned [data-chat-id="'+ids.Charlie+'"] .chat-app-icon').waitFor();assert.deepEqual((await sections()).map(s=>s.label),['Frame Studio','Lens','No app']);
 await call('sidebarChat',{action:'pin',chatId:ids.Charlie,pinned:false});await page.locator('.app-label').nth(2).waitFor();
 await row('Alpha').locator('.chat-link').click();await row('Charlie').locator('.chat-link').click({modifiers:['Shift']});
 assert.deepEqual(await page.locator('.chat-link[aria-pressed="true"]').evaluateAll(nodes=>nodes.map(n=>n.closest<HTMLElement>('[data-chat-id]')!.dataset.chatId)),[ids.Alpha,ids.Bravo,ids.Charlie]);
 // The setting is kept, and an unknown one is refused.
 await assert.rejects(call('sidebarSettings',{groupBy:'apps'}),/Invalid sidebar settings/);assert.equal((await call('state')).sidebar.preferences.groupBy,'app');
 // Inside one app the rows keep their mark and the list is one section.
 await page.getByLabel('Show chats for Lens',{exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.sidebar-chat').length===2);
 assert.deepEqual(await rows().locator('.chat-app-icon').evaluateAll(nodes=>nodes.map(n=>[n.getAttribute('aria-label'),n.textContent])),[['Lens','LE'],['Lens','LE']]);assert.deepEqual(await rows().locator('.sidebar-chat-title').allTextContents(),['Bravo','Charlie']);assert.equal(await page.locator('.app-label').count(),0);
 assert.ok(frame.id&&lens.id);assert.deepEqual(errors,[]);
 await fs.writeFile(path.join(data,'verified.json'),JSON.stringify({noAppsUnchanged:true,picture:true,initials:true,oneApp:true,outline:true,titlesAligned:true,hoverCard:true,stateOnCorner:true,groupByApp:true,pinnedMark:true,rangeSelection:true,settingKept:true,insideOneApp:true},null,2));console.log('PASS sidebar app marks and Group by App');console.log(data);
}finally{await app.evaluate(({app})=>app.quit()).catch(()=>{});await app.close().catch(()=>{});fake.stdin.end('\n');lines.close();await host.host('delete_key');execFileSync(PYTHON,['-c',"import sys;sys.path.insert(0,'backend');import windows_credentials as v;v.delete(sys.argv[1])",namespace+'/encryption'],{windowsHide:true});}
