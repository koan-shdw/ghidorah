// Settings › Memory and the "About you" step of setup (Koan 2026-12-24, version 2 of the mockup), in a hidden test
// copy on a stand-in model: the three questions save one line each, the page lists every saved line to change,
// remove and add, an app has lines of its own, answering again replaces the answers' lines only, and the next
// message a chat sends carries the lines.
import {_electron as electron} from 'playwright';
import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import assert from 'node:assert/strict';import {execFileSync,spawn} from 'node:child_process';
import {createInterface} from 'node:readline';import {once} from 'node:events';
import {Backend,PYTHON} from '../app/backend';import {mainWindow,pollState} from './fixtures/poll-state';

const root=process.cwd(),data=await fs.mkdtemp(path.join(root,'work','memory-page-')),folder=await fs.mkdtemp(path.join(os.tmpdir(),'tris-memory-page-')),namespace='Trismegistus/Test/'+path.basename(data);
const host=new Backend(root,data,namespace,()=>{});await host.host('initialize');await host.host('save_key',{key:'synthetic-deepseek-regression-credential'});
const records=path.join(data,'provider-requests.jsonl');
const fake=spawn(PYTHON,['tests/fake_provider.py'],{windowsHide:true,stdio:'pipe',env:{...process.env,FIXTURE_RECORDS:records}}),[line]=await once(createInterface({input:fake.stdout}),'line');
const app=await electron.launch({executablePath:process.env.TRISMEGISTUS_EXE,args:process.env.TRISMEGISTUS_EXE?['--hidden']:[root,'--hidden'],env:{...process.env,TRISMEGISTUS_TEST_DATA:data,TRISMEGISTUS_TEST_PROVIDER_URL:JSON.parse(line).url,TRISMEGISTUS_TEST_CLAUDE:path.join(root,'tests/fixtures/claude-cli.mjs'),TRISMEGISTUS_TEST_CLAUDE_NODE:process.execPath},timeout:60000});
try{
 const page=await mainWindow(app);page.setDefaultTimeout(15000);const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const call=(method:string,args:any={})=>page.evaluate(({method,args})=>window.desktop.invoke(method,args),{method,args});
 const click=(locator:any)=>locator.first().evaluate((element:HTMLElement)=>element.click());
 await pollState(page,s=>s.backend==='ready'&&!!s.availableModels?.includes('deepseek-flash'));await call('wizardFinish');await call('workingFolder',{folder});
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setBounds({x:0,y:0,width:1440,height:900}));
 const chatId=await call('addProject',{folder}) as string,saved=await call('savedAppSave',{name:'Atlas',chatIds:[chatId]});
 assert.deepEqual(await call('memoryView'),{limits:{user:4000,memory:8000},user:[],apps:[{id:saved.id,name:'Atlas',icon:'',lines:[]}]});

 // Setup: About you comes after Voice. Each answer shows as the line it will save, and Next saves them.
 for(const step of ['suppliers','claude','jev','listening','voice'])await call('wizardStep',{step,status:'skipped'});
 await call('wizardOpen');const setup=page.locator('dialog.wizard');await setup.waitFor();
 assert.equal(await setup.locator('.wizard-steps [aria-current=step]').textContent(),'About you');
 assert.deepEqual(await setup.locator('.wizard-steps li').allTextContents(),['Suppliers','Claude Code','Jev','Listening','Voice','About you','Start with Windows','Remote','Share with clients','Summary']);
 const remembered=()=>setup.locator('.memory-lines li').allTextContents();
 assert.deepEqual(await remembered(),['Answer a question and its line shows here.']);
 await setup.getByLabel('What should Ghidorah call you?',{exact:true}).fill('Sam');
 await setup.getByLabel('What do you work on?',{exact:true}).fill('I build desktop tools for film crews.');
 await setup.getByRole('button',{name:'I talk by voice',exact:true}).click();
 assert.equal(await setup.getByRole('button',{name:'I talk by voice',exact:true}).getAttribute('aria-pressed'),'true');
 const answers=['Goes by Sam.','About their work, in their own words: “I build desktop tools for film crews.”','Often talks by voice and plays replies aloud.'];
 assert.deepEqual(await remembered(),answers);
 assert.equal(await setup.locator('.memory-meter').textContent(),answers.join('\n§\n').length+' of 4,000 characters');
 assert.deepEqual((await call('memoryView')).user,[],'Nothing is saved before Next');
 await setup.getByRole('button',{name:'Next',exact:true}).click();
 let state=await pollState(page,s=>(s as any).wizard?.steps?.['about-you']==='done');
 assert.deepEqual((state as any).aboutYou,{name:'Sam',work:'I build desktop tools for film crews.',styles:['voice']});
 assert.deepEqual((await call('memoryView')).user,answers);
 assert.equal(await setup.locator('.wizard-steps [aria-current=step]').textContent(),'Start with Windows');
 await click(setup.getByRole('button',{name:'Skip',exact:true}));await click(setup.getByRole('button',{name:'Skip',exact:true}));await click(setup.getByRole('button',{name:'Skip',exact:true}));
 await setup.locator('.wizard-summary').waitFor();
 const row=setup.locator('.wizard-summary li',{hasText:'About you'});
 assert.match((await row.textContent())!,/3 lines saved\. Every chat reads them\./);
 await call('wizardFinish');await setup.waitFor({state:'detached'});

 // Settings › Memory: the same lines, each to change or remove, with a line of the user's own added.
 await click(page.locator('.rail-settings'));const settings=page.locator('dialog.settings-dialog');await settings.waitFor();
 await click(settings.locator('.settings-nav button',{hasText:'Memory'}));
 const about=settings.locator('.settings-card',{hasText:'Every chat reads these lines'}).first(),lines=()=>about.locator(':scope > .memory-lines li > span').allTextContents();
 await about.locator('.memory-lines li').first().waitFor();
 assert.deepEqual(await lines(),answers);
 const add=about.locator(':scope > .memory-add input');
 await add.fill('  Projects live   in D:/Work. ');await add.press('Enter');
 await about.locator('.memory-lines li',{hasText:'Projects live in D:/Work.'}).waitFor();
 assert.deepEqual((await call('memoryView')).user,[...answers,'Projects live in D:/Work.']);
 await about.getByLabel('Change: Projects live in D:/Work.',{exact:true}).click();
 const box=about.getByLabel('Line',{exact:true});assert.equal(await box.inputValue(),'Projects live in D:/Work.');
 await box.fill('Projects live in D:/Work/<project>.');await box.press('Enter');
 await about.locator('.memory-lines li',{hasText:'D:/Work/<project>.'}).waitFor();
 // Remove takes a line away, and Put it back returns it.
 await about.getByLabel('Remove: Often talks by voice and plays replies aloud.',{exact:true}).click();
 const undo=settings.locator('.memory-undo');await undo.waitFor();
 assert.deepEqual((await call('memoryView')).user,[answers[0],answers[1],'Projects live in D:/Work/<project>.']);
 await undo.getByRole('button',{name:'Put it back',exact:true}).click();await about.locator('.memory-lines li',{hasText:'Often talks by voice'}).waitFor();
 // A key is kept out, and the reason is said.
 await add.fill('The key is '+'sk'+'-'+'a'.repeat(40));await add.press('Enter');
 await settings.locator('.memory-settings > .error').waitFor();
 assert.match((await settings.locator('.memory-settings > .error').textContent())!,/Keep keys and passwords out of memory/);
 assert.equal((await call('memoryView')).user.length,4);

 // Answering the three questions again replaces the lines the last answers saved; the user's own line stays.
 await about.getByRole('button',{name:'Answer the three questions again',exact:true}).click();
 const name=about.getByLabel('What should Ghidorah call you?',{exact:true});assert.equal(await name.inputValue(),'Sam');
 await name.fill('Sami');await about.getByRole('button',{name:'One question at a time',exact:true}).click();
 await about.getByRole('button',{name:'Save answers',exact:true}).click();
 await about.locator(':scope > .memory-lines li',{hasText:'Goes by Sami.'}).waitFor();
 const user=(await call('memoryView')).user as string[];
 assert.deepEqual([...user].sort(),['Goes by Sami.',answers[1],answers[2],'Likes one question at a time.','Projects live in D:/Work/<project>.'].sort());
 assert.equal(user.includes('Goes by Sam.'),false);

 // An app has lines of its own, read by its chats only.
 const apps=settings.locator('.settings-card',{hasText:'Each app keeps its own lines'}),atlas=apps.locator('details.memory-app',{hasText:'Atlas'});
 assert.match((await atlas.locator('summary').textContent())!,/Atlas.*Nothing saved yet/);
 await atlas.getByLabel('Add a line for Atlas',{exact:true}).fill('Tests run with npm test.');await atlas.getByLabel('Add a line for Atlas',{exact:true}).press('Enter');
 await atlas.locator('.memory-lines li',{hasText:'Tests run with npm test.'}).waitFor();
 assert.match((await atlas.locator('summary').textContent())!,/1 line · 24 of 8,000 characters/);
 assert.deepEqual((await call('memoryView')).apps[0].lines,['Tests run with npm test.']);
 await assert.rejects(call('memoryEdit',{target:'app',app:'no-such-app',operations:[{action:'add',content:'x'}]}),/Choose whose memory to change/);
 await click(settings.locator('.settings-close'));await settings.waitFor({state:'detached'});

 // The chat's next message carries the lines: what the page saved is what a model reads.
 const turn=crypto.randomUUID();await call('submit',{id:turn,chatId,text:'Say hello in one line.',selected:true});
 await pollState(page,s=>s.turns.find(t=>t.id===turn)?.status==='completed',90000);
 const sent=await fs.readFile(records,'utf8');
 for(const text of ['Goes by Sami.','Projects live in D:/Work/<project>.','Tests run with npm test.','<about_the_user scope=','<app_memory app='])assert.ok(sent.includes(text)||sent.includes(JSON.stringify(text).slice(1,-1)),'The model was sent: '+text);
 assert.equal(sent.includes('Goes by Sam.'),false);
 assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(w=>w.isVisible())),false);assert.deepEqual(errors,[]);
 console.log('memory-page: passed');
}finally{await app.evaluate(({app})=>app.quit()).catch(()=>{});await app.close().catch(()=>{});fake.kill();execFileSync(PYTHON,['-c',"import sys;sys.path.insert(0,'backend');import windows_credentials as v;v.delete(sys.argv[1])",namespace+'/encryption'],{windowsHide:true,stdio:'ignore'});}
