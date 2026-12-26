// The Workspace panel as the Deck on a test copy with the stand-in Claude: a rail of named tools with the close
// button in the panel's corner, one bar, and Home as cards (Used, Changes, Plan, Outputs, Background); a tool opens
// from the rail or a card and its Detach and Pop out are in the bar's menu; an agent that waits is asked for in a
// strip at the top and has a card; an agent opens in place with its brief, its steps and its permission in the foot;
// Agents shows every agent on one time line; a finished agent moves to Finished; the stop squares stop an agent and
// a command. No real account is used.
import {_electron as electron} from 'playwright';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import assert from 'node:assert/strict';
import {mainWindow,pollState,wakeWindows} from './fixtures/poll-state';
import {openWorkspace} from './fixtures/chat-bar';

const root=path.resolve('.'),data=await fs.mkdtemp(path.join(root,'work','workspace-sections-')),folder=await fs.mkdtemp(path.join(root,'work','workspace-of-sections-'));
const git=(...args:string[])=>execFileSync('git',['-C',folder,...args],{windowsHide:true,encoding:'utf8'}).trim();
git('init','-q','-b','main');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');git('config','commit.gpgSign','false');git('config','core.hooksPath',path.join(folder,'.git/hooks'));
await fs.writeFile(path.join(folder,'kept.txt'),'one\n');git('add','.');git('commit','-q','-m','first');await fs.writeFile(path.join(folder,'kept.txt'),'one\ntwo\n');await fs.writeFile(path.join(folder,'new.txt'),'new\n');
const app=await electron.launch({executablePath:process.env.TRISMEGISTUS_EXE,args:process.env.TRISMEGISTUS_EXE?['--hidden','--disable-gpu']:[root,'--hidden','--disable-gpu'],env:{...process.env,TRISMEGISTUS_TEST_DATA:data,TRISMEGISTUS_TEST_CLAUDE:path.join(root,'tests/fixtures/claude-cli.mjs'),TRISMEGISTUS_TEST_CLAUDE_NODE:process.execPath},timeout:60000});
try{
 const page=await mainWindow(app);await wakeWindows(app);page.setDefaultTimeout(20000);const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await app.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].setBounds({x:0,y:0,width:1280,height:900});});
 const call=(method:string,args:any={})=>page.evaluate(({method,args})=>window.desktop.invoke(method,args),{method,args});
 const click=(locator:any)=>locator.first().evaluate((element:HTMLElement)=>element.click());
 const shot=async(name:string)=>{const png=await app.evaluate(async({BrowserWindow})=>{const w=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('index.html'))!;await w.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});await new Promise(r=>setTimeout(r,300));return (await w.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG().toString('base64');});await fs.mkdir(path.join(root,'work','workspace-sections-shots'),{recursive:true});await fs.writeFile(path.join(root,'work','workspace-sections-shots',name+'.png'),Buffer.from(png,'base64'));};
 await pollState(page,s=>s.backend==='ready'&&!!s.claude?.models?.length);await call('wizardFinish');await call('workingFolder',{folder});
 const chatId=await call('addProject',{folder}) as string;await call('addModel',{chatId,model:'claude-code:haiku'});
 if(await page.getByLabel('Close settings',{exact:true}).count())await click(page.getByLabel('Close settings',{exact:true}));
 await click(page.locator('[data-chat-id="'+chatId+'"] .chat-link'));
 const panel=page.locator('aside.workspace-panel'),body=panel.locator('.dk-scroll'),sec=(id:string)=>body.locator('[data-section="'+id+'"]'),bar=panel.locator('.dk-main>.sb-bar'),rail=panel.locator('.dk-rail');
 const tool=async(name:string)=>{await bar.locator('strong').filter({hasText:name}).waitFor();assert.equal(await body.count(),0,'a tool takes the page\'s place');};
 const pressed=(target:string)=>rail.locator(target).getAttribute('aria-pressed');
 const menuRows=async()=>{const button=bar.getByRole('button',{name:'Workspace menu',exact:true});await click(button);const rows=(await page.getByRole('menuitem').allInnerTexts()).map(text=>text.trim());await click(button);return rows;};
 const headings=()=>body.locator('.dk-card>h3').evaluateAll(list=>list.map(heading=>(heading.firstChild?.textContent||'').trim()));

 // The Workspace switch opens the panel on Home: cards, with the tools named on a rail and the close button in the corner.
 await openWorkspace(page,'tasks');await body.waitFor();
 assert.equal(await panel.locator('.workspace-nav,.workspace-title,.ws-back,.ws-sec').count(),0,'the tab strip, the old title, the back bar and the sections are gone');
 assert.deepEqual(await rail.locator('.dk-tool>span:not(.dk-badge)').allInnerTexts(),['Home','Agents','Changes','Files','Terminal','Preview']);assert.equal(await pressed('[data-page="home"]'),'true');
 const corner=await panel.evaluate(element=>{const box=element.getBoundingClientRect(),close=element.querySelector('[aria-label="Hide workspace"]')!.getBoundingClientRect();return {right:Math.round(box.right-close.right),top:Math.round(close.top-box.top)};});
 assert.ok(corner.right>=0&&corner.right<=24&&corner.top>=0&&corner.top<=12,'the close button is in the panel\'s top corner: '+JSON.stringify(corner));
 assert.equal(await page.locator('.pane-tabs').count(),0,'no strip of drag handles above the panes');
 assert.deepEqual(await headings(),['Used','Changes','Plan','Outputs','Background']);
 await sec('changes').locator('li').filter({hasText:'new.txt'}).waitFor();
 assert.match(await bar.innerText(),/Workspace\s*main/);
 const used=await sec('used').innerText();
 assert.ok(used.includes(path.basename(folder)),used);assert.match(used,/Manual/);assert.match(used,/2 changed/);assert.match(used,/Haiku[\s\S]*Not reported yet · High/);assert.match(used,/Manage[\s\S]*All subscriptions ›/);
 await sec('used').getByRole('img',{name:/Haiku.* context: not reported yet/}).waitFor();
 assert.match(await sec('changes').locator('h3').innerText(),/changes\s*2[\s\S]*Review ›/i);assert.deepEqual(await sec('changes').locator('li>code').allInnerTexts(),['M','??']);
 assert.match(await sec('plan').innerText(),/No plan yet/);assert.match(await sec('outputs').innerText(),/No saved outputs/);assert.match(await sec('background').innerText(),/Nothing running/);
 assert.equal(await rail.locator('[data-open="changes"] .dk-badge').innerText(),'2');assert.equal(await rail.locator('[data-page="agents"] .dk-badge').count(),0);
 assert.deepEqual(await menuRows(),['Move this pane…']);
 await shot('home');await page.evaluate(()=>{document.documentElement.dataset.theme='light';});await shot('home-light');await page.evaluate(()=>{document.documentElement.dataset.theme='dark';});
 console.log('PASS the panel opens on Home: the rail, the close button in the corner and cards for use, changes, plan, outputs and background');

 // A tool opens from the rail; its Detach and Pop out are in the bar's menu; Home is one click back.
 await click(rail.locator('[data-open="files"]'));await tool('Files');assert.equal(await pressed('[data-open="files"]'),'true');assert.equal(await pressed('[data-page="home"]'),'false');
 await page.getByRole('region',{name:'Files view',exact:true}).locator('.workspace-files button').filter({hasText:'kept.txt'}).waitFor();
 assert.deepEqual(await menuRows(),['Detach Files to a pane','Pop out Files to a window','Move this pane…']);
 await shot('tool-files');
 await click(rail.locator('[data-page="home"]'));await body.waitFor();assert.match(await bar.innerText(),/^Workspace/);
 // From a card: the chip of changed files and Review open Changes. From the fixture: by the rail.
 await click(sec('used').locator('[data-open="changes"]'));await tool('Changes');await page.getByRole('region',{name:'Changes view',exact:true}).locator('.change-list').getByText('new.txt',{exact:true}).waitFor();
 await openWorkspace(page,'plan');await body.waitFor();
 await click(sec('changes').getByRole('button',{name:'Review ›',exact:true}));await tool('Changes');
 await openWorkspace(page,'terminal');await tool('Terminal');for(let n=0;n<150&&!((await call('terminalList',{chatId})) as any[]).length;n++)await page.waitForTimeout(100);
 assert.equal(((await call('terminalList',{chatId})) as any[]).length,1,'Terminal on the rail starts the first terminal');
 for(const terminal of (await call('terminalList',{chatId})) as any[])await call('terminalClose',{chatId,id:terminal.id});
 await openWorkspace(page,'preview');await tool('Preview');await openWorkspace(page,'tasks');await body.waitFor();
 // The Used card's links: Manage opens the chat's context, All subscriptions opens that Settings page.
 await click(sec('used').getByRole('button',{name:'Manage',exact:true}));await page.getByRole('dialog',{name:'Chat context'}).waitFor();await click(page.getByLabel('Close chat context',{exact:true}));
 await click(sec('used').getByRole('button',{name:'All subscriptions ›',exact:true}));await page.getByRole('dialog',{name:'Settings',exact:true}).locator('.sub-page').waitFor();await click(page.getByLabel('Close settings',{exact:true}));
 console.log('PASS a tool opens from the rail and from a card, with Detach and Pop out in the bar\'s menu; Manage and All subscriptions open their pages');

 // Agents: one that waits is asked for in the strip and has a card; the rail counts it; the pills fold to one line.
 const agentOf=async(file:string)=>{
  const origin=crypto.randomUUID();await call('submit',{id:origin,chatId,text:JSON.stringify({action:'agent',path:file,delay:300}),models:['claude-code:haiku']});
  const state=await pollState(page,s=>s.turns.some(t=>t.automatic?.originTurnId===origin&&t.automatic.kind==='agent'&&t.status==='waiting')&&s.approvals.some(a=>a.status==='pending'),60000);
  return state.turns.find(t=>t.automatic?.originTurnId===origin&&t.automatic.kind==='agent')!;};
 const card=(id:string)=>panel.locator('.dk-agent[data-agent="'+id+'"]'),need=panel.locator('.sb-need'),badge=rail.locator('[data-page="agents"] .dk-badge');
 const first=await agentOf('one.txt'),name=first.automatic!.description||'Agent';await card(first.id).and(panel.locator('.dk-agent.ask')).waitFor();
 const waiting=await card(first.id).innerText();assert.ok(waiting.includes(name),waiting);assert.match(waiting,/Needs your permission: Write one\.txt/);
 await card(first.id).locator('.agent-model',{hasText:/^Haiku 4\.5$/}).waitFor();// the card names the model the agent resolved to
 await need.waitFor();const strip=await need.innerText();assert.ok(strip.includes(name),strip);assert.match(strip,/Needs your permission: Write one\.txt[\s\S]*Allow once[\s\S]*Deny/);
 await rail.locator('[data-page="agents"] .dk-badge.ask').waitFor();assert.equal(await badge.innerText(),'1');
 assert.deepEqual(await headings(),['Used','Changes','Plan','Outputs','Background'],'no Finished card before an agent has ended');
 assert.match(await page.locator('.agent-pills-head').innerText(),/1\s*agent working · 1 needs you[\s\S]*Show/);assert.equal(await page.locator('.agent-pills .agent-pill').count(),0,'the pills fold to one line while the panel shows the agents');
 const second=await agentOf('two.txt');await page.waitForFunction(()=>document.querySelectorAll('.dk-scroll .dk-agent.ask').length===2);
 assert.equal(await badge.innerText(),'2');assert.equal(await need.count(),2);assert.deepEqual(await menuRows(),['Stop all agents','Move this pane…']);
 await shot('agents-waiting');
 // The Tasks view opens from the Plan card and has the way back.
 await click(sec('plan').getByRole('button',{name:'Tasks ›',exact:true}));await tool('Tasks');assert.match(await bar.innerText(),/Workspace\s*Tasks/);assert.equal(await need.count(),2,'the strip stays while a tool is open');
 await click(bar.getByRole('button',{name:'Back to Workspace',exact:true}));await body.waitFor();
 // Allow on the strip: the agent writes its file and moves to Finished.
 await click(need.filter({hasText:'one.txt'}).getByRole('button',{name:'Allow once',exact:true}));
 await pollState(page,s=>s.turns.find(t=>t.id===first.id)?.status==='completed',60000);
 assert.equal(await fs.readFile(path.join(folder,'one.txt'),'utf8').then(()=>true,()=>false),true,'the allowed write happened');
 await sec('finished').waitFor();assert.match(await sec('finished').innerText(),/finished\s*1[\s\S]*All agents ›[\s\S]*✓[\s\S]*Haiku 4\.5 · \d+[smh]/i);
 await page.waitForFunction(()=>document.querySelectorAll('.dk-scroll .dk-agent').length===1&&document.querySelectorAll('.sb-need').length===1);assert.equal(await badge.innerText(),'1');
 console.log('PASS a waiting agent is asked for in the strip and has a card; Allow there lets it finish and it moves to Finished');

 // An agent opens in place: the way back, its facts, its brief, and its permission in the foot with See it.
 await click(card(second.id).locator('.dk-agent-name'));const view=panel.getByRole('region',{name:'Agent: '+name,exact:true});await view.waitFor();
 assert.equal(await body.count(),0,'the agent takes the page\'s place');assert.equal(await pressed('[data-page="agents"]'),'true');assert.equal(await need.count(),0,'the open agent asks in its own foot');
 assert.match(await view.locator('.sb-bar').innerText(),/Workspace\s*Fixture agent/);
 const facts=await view.locator('.sv-meta').innerText();assert.match(facts,/Haiku 4\.5[\s\S]*Waiting for you[\s\S]*\d+:\d\d[\s\S]*\d+ actions?/);
 assert.match(await view.locator('.sv-brief').first().innerText(),/Brief\s*Perform the assigned file task/);
 const foot=view.locator('.sv-foot');assert.match(await foot.innerText(),/Needs your permission: Write two\.txt[\s\S]*See it[\s\S]*Allow once[\s\S]*Deny/);
 await click(foot.getByRole('button',{name:'See it',exact:true}));await foot.locator('.sv-asked').waitFor();assert.match(await foot.locator('.sv-asked').innerText(),/agent-result/);
 assert.equal(await view.locator('.dk-hop button').count(),1,'the other agent is one click away');
 await click(view.getByRole('button',{name:'Agent menu',exact:true}));
 assert.deepEqual((await page.getByRole('menuitem').allInnerTexts()).map(text=>text.trim()),['View: Normal','View: Thinking','View: Verbose','Copy the result','Stop agent','Open in its own window','Move this pane…']);
 await click(page.getByRole('menuitem',{name:'View: Verbose',exact:true}));await view.locator('.sv-meta').getByText('Verbose view',{exact:true}).waitFor();
 await shot('agent-open');
 // The other agent's chip opens it: it has ended, so its result shows.
 await click(view.locator('.dk-hop button'));await panel.locator('.sv-result').waitFor();
 assert.match(await panel.locator('.sv-result').innerText(),/Result[\s\S]*Agent complete\./);assert.match(await panel.locator('.sv-foot').innerText(),/The result went back to the chat\./);
 await shot('agent-done');
 await click(panel.getByRole('button',{name:'Back to Workspace',exact:true}));await body.waitFor();assert.equal(await pressed('[data-page="home"]'),'true');
 console.log('PASS an agent opens in place with its facts, brief, permission and menu; a finished one shows its result');

 // Agents: every agent on one time line, a card each; the stop square stops one.
 await click(rail.locator('[data-page="agents"]'));await panel.locator('.dk-scroll[data-page="agents"]').waitFor();assert.match(await bar.innerText(),/^Agents\s*2/);
 assert.equal(await panel.locator('.dk-lanes .dk-lane').count(),2);assert.equal(await panel.locator('.dk-lane.ask .dk-lane-track>i.wait').count(),1,'the wait shows on its lane');
 assert.equal(await panel.locator('.dk-scroll .dk-agent').count(),2);assert.match(await card(first.id).innerText(),/Agent complete\./);
 await shot('agents-page');
 await click(panel.locator('.dk-lane.ask'));await view.waitFor();assert.match(await view.locator('.sb-bar').innerText(),/Agents\s*Fixture agent/);await click(view.getByRole('button',{name:'Back to Agents',exact:true}));
 await click(card(second.id).locator('.ws-stop'));
 const end=await pollState(page,s=>!['running','waiting'].includes(s.turns.find(t=>t.id===second.id)?.status||''),60000);assert.equal(end.turns.find(t=>t.id===second.id)!.status,'stopped');
 await panel.locator('.dk-agent.stopped[data-agent="'+second.id+'"]').waitFor({timeout:15000});assert.equal(await badge.count(),0);assert.equal(await need.count(),0);
 assert.equal(await fs.readFile(path.join(folder,'two.txt'),'utf8').then(()=>true,()=>false),false,'a stopped agent wrote nothing');
 await click(rail.locator('[data-page="home"]'));await sec('finished').waitFor();assert.match(await sec('finished').innerText(),/finished\s*2[\s\S]*✕[\s\S]*stopped/i);
 await page.waitForFunction(()=>/one\.txt/.test(document.querySelector<HTMLElement>('[data-section="changes"]')?.innerText||''),null,{timeout:15000});
 await shot('agents-finished');
 console.log('PASS Agents shows every agent on one time line; the stop square stops one and it moves to Finished');

 // Background: a command the reply left running is a row with a stop square.
 const server=net.createServer();server.listen(0,'127.0.0.1');await once(server,'listening');const port=(server.address() as net.AddressInfo).port;await new Promise<void>(resolve=>server.close(()=>resolve()));
 const origin=crypto.randomUUID();await call('submit',{id:origin,chatId,text:JSON.stringify({action:'background',port,inspect:true,command:'fixture server'}),models:['claude-code:haiku']});
 for(const until=Date.now()+60000;;){const state=await call('state') as any;if(state.background?.some((row:any)=>row.turnId===origin&&row.status==='running'))break;if(Date.now()>until)throw Error('The background command did not start.');for(const ask of state.approvals.filter((a:any)=>a.status==='pending'))await call('approve',{id:ask.id,choice:'once'}).catch(()=>{});await page.waitForTimeout(100);}
 await sec('background').locator('li').filter({hasText:'fixture server'}).waitFor();assert.match(await sec('background').locator('h3').innerText(),/background\s*1/i);await shot('background');
 await click(sec('background').locator('.ws-stop'));
 await pollState(page,s=>!s.background?.some(row=>row.turnId===origin&&['running','checking','stopping'].includes(row.status)),60000);
 await page.waitForFunction(()=>/Nothing running/.test(document.querySelector<HTMLElement>('[data-section="background"]')?.innerText||''),null,{timeout:15000});
 assert.deepEqual(errors,[]);
 console.log('PASS a running command is a row in Background and its stop square stops it');
}finally{await app.evaluate(({app})=>app.quit()).catch(()=>{});await app.close().catch(()=>{});await fs.rm(folder,{recursive:true,force:true});}
