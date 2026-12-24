import {_electron as electron} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {Backend,PYTHON} from '../app/backend';
import {addMenu,removeModel} from './fixtures/chat-bar';

const root=path.resolve('.'),data=path.join(root,'work','gpt-'+Date.now()),folder=path.join(data,'workspace');
await fs.mkdir(folder,{recursive:true});
const namespace='Trismegistus/Test/'+path.basename(data),host=new Backend(root,data,namespace,()=>{});
await host.host('initialize');await host.host('save_key',{key:'synthetic-deepseek-regression-credential'});
const codex=spawn(PYTHON,['tests/fake_codex.py',namespace,path.join(data,'gpt-requests.jsonl')],{env:host.environment(),windowsHide:true,stdio:'pipe'});
codex.stderr.on('data',b=>process.stderr.write(b));
const codexLines=createInterface({input:codex.stdout});const [codexLine]=await once(codexLines,'line');const gptUrl=JSON.parse(codexLine).url;
const deepseek=spawn(PYTHON,['tests/fake_provider.py'],{env:{...process.env},windowsHide:true,stdio:'pipe'});
const dsLines=createInterface({input:deepseek.stdout});const [dsLine]=await once(dsLines,'line');
const instance=await electron.launch({executablePath:process.env.TRISMEGISTUS_EXE,args:process.env.TRISMEGISTUS_EXE?[]:[root],env:{...process.env,TRISMEGISTUS_TEST_DATA:data,TRISMEGISTUS_TEST_CODEX_URL:gptUrl,TRISMEGISTUS_TEST_PROVIDER_URL:JSON.parse(dsLine).url},timeout:30000});
try{
  await instance.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(window=>window.hide()));
  const page=await instance.firstWindow();page.setDefaultTimeout(15000);
  const call=(method:string,args:any={})=>page.evaluate(({method,args})=>window.desktop.invoke(method,args),{method,args});
  const wait=async(predicate:(s:any)=>boolean)=>{const end=Date.now()+100000;while(Date.now()<end){const s=await call('state');if(predicate(s))return s;const failed=s.turns.find((t:any)=>['failed','interrupted'].includes(t.status));if(failed)throw Error(JSON.stringify(failed));await page.waitForTimeout(200);}throw Error('Timed out');};
  await wait(s=>s.backend==='ready'&&s.codex?.models.includes('gpt-6-astra'));
  const chatId=await call('addProject',{folder});
  const submit=async(text:string,model:string)=>{await call('modelSelection',{chatId,model,selected:true});const id=crypto.randomUUID();await call('submit',{id,chatId,text});return id;};
  const first=await submit('Remember copperfinch.','deepseek-flash');await wait(s=>s.turns.find((t:any)=>t.id===first)?.status==='completed');
  await addMenu(page,'Add a model');
  const settings=page.locator('dialog.settings');
  const full=settings.getByRole('region',{name:'All available models',exact:true});
  const favourites=settings.getByRole('region',{name:'Favourite models',exact:true});
  assert.equal(await settings.locator('input[type=password]').count(),0);
  assert.equal(await settings.getByRole('button',{name:'Sign in again',exact:true}).count(),0);
  await full.getByRole('button',{name:'Add GPT-6 Astra to this chat',exact:true}).click({button:'right'});
  await favourites.getByRole('button',{name:'Add GPT-6 Astra to this chat',exact:true}).waitFor();
  assert.deepEqual((await call('state')).chats.find((c:any)=>c.id===chatId).pool,['deepseek-flash']);
  await favourites.getByRole('button',{name:'Add GPT-6 Astra to this chat',exact:true}).click();
  await wait(s=>s.chats.find((c:any)=>c.id===chatId).pool.includes('gpt-6-astra'));
  assert.ok(await full.getByRole('button',{name:'GPT-6 Astra is in this chat',exact:true}).isDisabled());
  assert.deepEqual((await call('state')).defaultModels,['deepseek-flash']);
  await page.screenshot({path:path.join(root,'work','model-pool.png')});
  await settings.getByRole('button',{name:'Manage connections →',exact:true}).click();
  assert.equal(await settings.getByRole('button',{name:/to this chat/}).count(),0);
  await page.getByLabel('Connection supplier',{exact:true}).first().click();await page.locator('.choice-options label').filter({hasText:/^OpenAI$/}).click();
  await page.getByRole('button',{name:'Switch account',exact:true}).waitFor({state:'visible'});
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'New chat',exact:true}).first().click();
  const otherId=(await wait(s=>s.chats.length===2)).chats.at(-1).id;
  assert.deepEqual((await call('state')).chats.find((c:any)=>c.id===otherId).pool,['deepseek-flash']);
  await addMenu(page,'Add a model');
  await favourites.getByRole('button',{name:'Add GPT-6 Astra to this chat',exact:true}).waitFor();
  await favourites.getByRole('button',{name:'Unfavourite GPT-6 Astra',exact:true}).click();
  await wait(s=>s.favouriteModels.length===0);
  await full.getByRole('button',{name:'Favourite GPT-6 Astra',exact:true}).click();
  await wait(s=>s.favouriteModels.includes('gpt-6-astra'));
  await page.keyboard.press('Escape');
  await page.locator('.rail-settings').click();await settings.getByRole('button',{name:'Default models',exact:true}).click();
  await settings.getByRole('region',{name:'All available models',exact:true}).getByRole('button',{name:'Add GPT-6 Astra to defaults',exact:true}).click();
  await wait(s=>s.defaultModels.includes('gpt-6-astra'));
  assert.deepEqual((await call('state')).chats.find((c:any)=>c.id===otherId).pool,['deepseek-flash']);
  await settings.getByRole('region',{name:'All available models',exact:true}).getByRole('button',{name:'Remove GPT-6 Astra from defaults',exact:true}).click();
  await wait(s=>s.defaultModels.length===1);await page.keyboard.press('Escape');
  await page.locator('.chat-link').filter({hasText:'Remember copperfinch.'}).click();
  await page.getByRole('button',{name:'GPT-6 Astra',exact:true}).first().waitFor();
  const second=await submit('What word did I ask you to remember?','gpt-6-astra');
  let state=await wait(s=>s.turns.find((t:any)=>t.id===second)?.status==='completed');
  assert.match(state.turns.find((t:any)=>t.id===second).text,/copperfinch/);
  // Usage for every model in the chat and the accounts is the chat's "Context window and usage" panel (the
  // separate all-models panel was folded into it).
  const ring=page.getByRole('button',{name:'Context window and usage',exact:true}).first();await ring.click();
  const usage=page.getByRole('dialog',{name:'Context window and usage',exact:true});await usage.waitFor();
  assert.ok(await usage.getByRole('region',{name:'DeepSeek usage',exact:true}).isVisible());
  const gptUsage=usage.getByRole('region',{name:'GPT-6 Astra usage',exact:true});
  assert.equal(await gptUsage.locator('.usage-tokens').getAttribute('title'),'120 tokens in this chat');
  assert.match(await gptUsage.locator('.usage-context').getAttribute('title')||'',/100 \/ 272,000/);
  assert.match(await usage.getByRole('region',{name:'OpenAI account usage',exact:true}).innerText(),/5-hour limit[\s\S]*88% left/);
  assert.equal(await usage.getByRole('region',{name:'OpenAI account usage',exact:true}).count(),1);
  await page.screenshot({path:path.join(root,'work','all-model-usage.png')});
  await page.keyboard.press('Escape');assert.equal(await usage.count(),0);
  assert.ok(await ring.evaluate(element=>element===document.activeElement));
  const requests=(await fs.readFile(path.join(data,'gpt-requests.jsonl'),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
  assert.equal(requests[0].model,'gpt-6-astra');assert.match(JSON.stringify(requests[0].input),/copperfinch/);
  console.log('PASS catalog fixture, separate model pool/connections, favourites, chat isolation, unchanged defaults and DeepSeek → GPT context');
  await page.reload();await page.getByLabel('Add',{exact:true}).waitFor();
  assert.deepEqual((await call('state')).favouriteModels,['gpt-6-astra']);
  await page.locator('.chat-link').filter({hasText:'Remember copperfinch.'}).click();
  await removeModel(page,'GPT-6 Astra');
  await wait(s=>!s.chats.find((c:any)=>c.id===chatId).pool.includes('gpt-6-astra'));
  assert.ok((await call('state')).turns.some((t:any)=>t.id===second&&t.status==='completed'));
  // The chat's last model has left it and none is picked (Koan 2026-12-24): the message does not wait. A model still
  // in the chat answers, never the removed one.
  const kept=crypto.randomUUID();await call('submit',{id:kept,chatId,text:'Removed model must not be routed automatically.'});
  assert.equal((await wait(s=>s.turns.find((t:any)=>t.id===kept)?.status==='completed')).turns.find((t:any)=>t.id===kept).model,'deepseek-flash');
  await addMenu(page,'Add a model');
  await favourites.getByRole('button',{name:'Add GPT-6 Astra to this chat',exact:true}).click();
  await wait(s=>s.chats.find((c:any)=>c.id===chatId).pool.includes('gpt-6-astra'));await page.keyboard.press('Escape');
  const third=await submit('WRITE_GPT_FIXTURE','gpt-6-astra');
  state=await wait(s=>s.approvals.some((a:any)=>a.turnId===third&&a.status==='pending'));
  const approval=state.approvals.find((a:any)=>a.turnId===third&&a.status==='pending');await call('approve',{id:approval.id,choice:'once'});
  await wait(s=>s.turns.find((t:any)=>t.id===third)?.status==='completed');
  assert.equal(await fs.readFile(path.join(folder,'gpt-result.txt'),'utf8'),'GPT tool approved.');
  const fourth=await submit('SLOW_GPT_FIXTURE','gpt-6-astra');await wait(s=>s.turns.find((t:any)=>t.id===fourth)?.text.length>15);await assert.rejects(call('removeModel',{chatId,model:'gpt-6-astra'}),/Stop this model/);await call('stop',{chatId});await wait(s=>s.turns.find((t:any)=>t.id===fourth)?.status==='stopped');
  const fifth=await submit('Continue with DeepSeek.','deepseek-flash');await wait(s=>s.turns.find((t:any)=>t.id===fifth)?.status==='completed');
  console.log('PASS GPT streaming, approved file write, cancellation and switch back to DeepSeek');
  assert.doesNotMatch(await fs.readFile(path.join(data,'hermes','auth.json'),'utf8'),/fixture-refresh/);
  const profiles=await fs.readdir(path.join(data,'hermes','profiles'));
  for(const profile of profiles){const file=path.join(data,'hermes','profiles',profile,'auth.json');if(await fs.access(file).then(()=>true,()=>false))assert.doesNotMatch(await fs.readFile(file,'utf8'),/fixture-refresh/);}
}catch(error){const page=await instance.firstWindow();await page.screenshot({path:path.join(root,'work','gpt-ui-failure.png')});console.log(await page.locator('.settings').innerText().catch(()=>''));throw error;}finally{
  await instance.evaluate(({app})=>app.quit());await instance.close();codex.stdin.end('\n');deepseek.stdin.end('\n');codexLines.close();dsLines.close();await host.host('delete_key');
}

const {Store}=await import('../app/store');const saved=new Store(path.join(data,'chat.sqlite'));try{assert.deepEqual(saved.get<any>('settings','favourite-models').models,['gpt-6-astra']);console.log('PASS favourites persisted across database reopen');}finally{saved.db.close();}
