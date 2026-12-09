import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Store} from '../app/store';
import {AccountHealth,blockedFor,googleRefill,healthOf} from '../app/availability';
import {limitReset} from '../app/limit-pause';

test('OpenAI API credit and ChatGPT subscription refusals remain separate across restart',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'tris-openai-health-')),file=path.join(directory,'chat.sqlite');let store=new Store(file),health=new AccountHealth(store);
 const api='api:openai-api:gpt-6-astra',subscription='gpt-6-astra';
 try{
  health.hermes(api,{error_surface:{provider:'openai-api',layer:'billing',code:'insufficient_quota'}});
  assert.equal(blockedFor(health.rows(),api)?.reason,'credit');assert.equal(blockedFor(health.rows(),subscription),undefined);
  health.hermes(subscription,{error_surface:{provider:'openai-codex',layer:'auth',code:'auth'}});
  store.db.close();store=new Store(file);health=new AccountHealth(store);
  health.clear('openai-api',['billing'],Date.now());
  assert.equal(blockedFor(health.rows(),api),undefined);assert.equal(blockedFor(health.rows(),subscription)?.reason,'auth');
 }finally{store.db.close();fs.rmSync(directory,{recursive:true,force:true});}
});

test('account evidence persists, stale checks cannot clear it, and model windows release only their own scope',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'tris-health-')),file=path.join(directory,'chat.sqlite');let store=new Store(file),health=new AccountHealth(store);
 try{
  const now=Date.now(),model='claude-code:opus';
  health.observe('deepseek','billing','credit',true,now);health.observe('deepseek','billing','credit',false,now-1);
  assert.equal(blockedFor(health.rows(),'deepseek-flash')?.reason,'credit');
  health.claude(model,{type:'rate_limit_event',rate_limit_info:{status:'rejected',rateLimitType:'seven_day_opus',resetsAt:(now+60000)/1000}},now);
  assert.equal(blockedFor(health.rows(),model)?.reason,'limit');assert.equal(blockedFor(health.rows(),'claude-code:haiku'),undefined);
  health.claudeUsage({rate_limits_available:false},now+1);assert.ok(blockedFor(health.rows(),model));
  health.claudeUsage({rate_limits_available:true,rate_limits:{five_hour:{utilization:12}}},now+1);assert.ok(blockedFor(health.rows(),model),'An available five-hour window cannot clear exhausted weekly usage');
  assert.equal(blockedFor(health.rows(),model,now+60001),undefined);
  health.hermes('gpt-6-astra',{error_surface:{provider:'openai-codex',layer:'billing',code:'billing_unverified'}});assert.equal(blockedFor(health.rows(),'gpt-6-astra'),undefined);
  health.hermes('gpt-6-astra',{error_surface:{provider:'openai-codex',layer:'auth',code:'auth'}});
  store.db.close();store=new Store(file);health=new AccountHealth(store);assert.equal(blockedFor(health.rows(),'gpt-6-astra')?.reason,'auth');assert.ok(blockedFor(health.rows(),'deepseek-flash'));
  health.observe('deepseek','billing','credit',false,now+2);assert.equal(blockedFor(health.rows(),'deepseek-flash'),undefined);assert.ok(blockedFor(health.rows(),'gpt-6-astra'));
 }finally{store.db.close();fs.rmSync(directory,{recursive:true,force:true});}
});


// Koan 2026-11-14: the meter no longer holds a Claude message; only Claude's own refusal does. Max has the 5-hour
// session limit and verified Ultra has none, so the hold follows what Claude does with a message, not the meter.
test('a full Claude usage window holds nothing; only Claude\'s own refusal holds a message',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'tris-claude-meter-')),store=new Store(path.join(directory,'chat.sqlite')),health=new AccountHealth(store);
 // A refusal is stamped with the clock, a check with the time it started: the test moves one clock for both.
 const real=Date.now;let now=real();Date.now=()=>now;const tick=()=>(now+=1000);
 const model='claude-code:fable',reset=now+3600000,later=new Date(reset).toISOString(),full={rate_limits_available:true,rate_limits:{five_hour:{utilization:100,resets_at:later},seven_day:{utilization:82,resets_at:later}}};
 const refuse=()=>health.claude(model,{type:'rate_limit_event',rate_limit_info:{status:'rejected',rateLimitType:'five_hour',resetsAt:reset/1000}},tick());
 try{
  health.claudeUsage(full,tick());
  assert.equal(blockedFor(health.rows(),model),undefined,'The meter at 100% does not hold a Claude message');
  // A hold the meter of an older version saved is lifted by the next check.
  store.put('availability',{id:'claude-code:rate:five_hour:account',provider:'claude-code',key:'rate:five_hour',scope:'account',reason:'limit',blocked:true,observedAt:tick(),resetAt:reset});
  assert.ok(blockedFor(health.rows(),model));
  health.claudeUsage(full,tick());assert.equal(blockedFor(health.rows(),model),undefined,'An older version\'s meter hold is lifted');
  // Claude refuses: the message waits, and a full meter leaves that as it is.
  refuse();
  const refused=blockedFor(health.rows(),model);assert.equal(refused?.reason,'limit');assert.equal(refused?.refused,true);assert.equal(refused?.resetAt,reset);
  health.claudeUsage(full,tick());assert.ok(blockedFor(health.rows(),model),'A full meter does not lift Claude\'s own refusal');
  // Usage credits switched on lift it: the message goes, and Claude refuses again if they run out.
  health.claudeUsage({rate_limits_available:true,rate_limits:{...full.rate_limits,spend:{enabled:false,disabled_reason:'out_of_credits'}}},tick());assert.ok(blockedFor(health.rows(),model),'Credits that are off lift nothing');
  health.claudeUsage({rate_limits_available:true,rate_limits:{...full.rate_limits,spend:{enabled:true}}},tick());assert.equal(blockedFor(health.rows(),model),undefined,'Credits switched on lift the refusal');
  // A window with room lifts a refusal early, as before.
  refuse();assert.ok(blockedFor(health.rows(),model));
  health.claudeUsage({rate_limits_available:true,rate_limits:{five_hour:{utilization:3,resets_at:later}}},tick());assert.equal(blockedFor(health.rows(),model),undefined);
 }finally{Date.now=real;store.db.close();fs.rmSync(directory,{recursive:true,force:true});}
});

// Koan 2026-11-27: Fable credits came back early, but the refusal sat under a limit type the meter never read.
test('a model\'s own weekly bucket with room lifts Claude\'s refusal on that model alone',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'tris-claude-model-bucket-')),store=new Store(path.join(directory,'chat.sqlite')),health=new AccountHealth(store);
 const real=Date.now;let now=real();Date.now=()=>now;const tick=()=>(now+=1000);
 const fable='claude-code:claude-fable-5-1',opus='claude-code:claude-opus-5-5',reset=now+86400000;
 const usage=(utilization:number)=>({rate_limits_available:true,rate_limits:{five_hour:{utilization:100},seven_day:{utilization:100},model_scoped:[{display_name:'Fable',utilization}]}});
 try{
  health.claude(fable,{type:'rate_limit_event',rate_limit_info:{status:'rejected',rateLimitType:'seven_day_fable',resetsAt:reset/1000}},tick());
  health.claude(opus,{type:'rate_limit_event',rate_limit_info:{status:'rejected',rateLimitType:'seven_day_other',resetsAt:reset/1000}},tick());
  assert.ok(blockedFor(health.rows(),fable));assert.ok(blockedFor(health.rows(),opus));
  health.claudeUsage(usage(100),tick());assert.ok(blockedFor(health.rows(),fable),'a full bucket lifts nothing');
  health.claudeUsage(usage(4),tick());
  assert.equal(blockedFor(health.rows(),fable),undefined,'Fable has room again');
  assert.ok(blockedFor(health.rows(),opus),'another model\'s refusal stays');
 }finally{Date.now=real;store.db.close();fs.rmSync(directory,{recursive:true,force:true});}
});

test('Alibaba free-tier quota and entitlement failures affect only the refused model',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'tris-alibaba-health-')),store=new Store(path.join(directory,'chat.sqlite')),health=new AccountHealth(store);
 const model='api:alibaba:qwen-plus',other='api:alibaba:qwen-turbo';
 try{
  health.hermes(model,{error_surface:{provider:'alibaba',layer:'provider',code:'model_quota_exhausted'}});
  assert.equal(blockedFor(health.rows(),model)?.reason,'limit');assert.equal(blockedFor(health.rows(),other),undefined);
  health.clear('alibaba',['auth'],Date.now());assert.ok(blockedFor(health.rows(),model));
  health.clear('alibaba',['limit'],Date.now());assert.equal(blockedFor(health.rows(),model),undefined);
  health.hermes(model,{error_surface:{provider:'alibaba',layer:'provider',code:'model_entitlement'}});
  assert.equal(blockedFor(health.rows(),model)?.reason,'model');assert.equal(blockedFor(health.rows(),other),undefined);
 }finally{store.db.close();fs.rmSync(directory,{recursive:true,force:true});}
});

test('pill health reads the 5-minute check results',()=>{
 for(const status of ['Connected','Signed in'])assert.equal(healthOf(status),'ok');
 for(const status of ['Credit exhausted','Usage limit reached'])assert.equal(healthOf(status),'limited');
 for(const status of ['Authentication failed','Not connected','Sign in again','Sign in to Claude Code with your subscription','Claude Code is signed out','Access denied','Claude Code not installed'])assert.equal(healthOf(status),'down');
 for(const status of ['Unverified','Waiting for sign-in','Model check unavailable','Last turn failed',undefined])assert.equal(healthOf(status),'unknown');
 const row={id:'deepseek:billing:account',provider:'deepseek',key:'billing',scope:'account',blocked:true,reason:'credit' as const,resetAt:null,observedAt:0};
 assert.equal(healthOf('Connected',row),'limited');assert.equal(healthOf('Connected',{...row,reason:'model'}),'down');
});

test('Gemini quota preserves model scope, shared quota and explicit recovery without implying prepaid credit',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'tris-gemini-health-')),store=new Store(path.join(directory,'chat.sqlite')),health=new AccountHealth(store);
 const model='api:gemini:gemini-3.8-flash',other='api:gemini:gemini-3.8-pro';
 try{
  health.hermes(model,{error_surface:{provider:'gemini',layer:'provider',code:'model_quota_exhausted',window:'day'}});
  const refill=googleRefill(Date.now());
  assert.equal(blockedFor(health.rows(),model)?.reason,'limit');assert.equal(blockedFor(health.rows(),model)?.resetAt,refill,'a daily limit ends at Google\'s refill');assert.equal(blockedFor(health.rows(),other),undefined);
  assert.equal(limitReset(health.rows(),model),refill,'a message it stops waits for the refill');
  health.clear('gemini',['auth'],Date.now());assert.ok(blockedFor(health.rows(),model));assert.equal(healthOf('Connected',blockedFor(health.rows(),model)),'limited');
  health.hermes(model,{error_surface:{provider:'gemini',layer:'provider',code:'rate_limit'}});assert.equal(blockedFor(health.rows(),other),undefined);
  // The reply that block stopped ends with its time; that must not spread the block to every Gemini model.
  health.hermes(model,{error_surface:{provider:'gemini',layer:'provider',code:'rate_limit',resets_at:refill/1000}});assert.equal(blockedFor(health.rows(),other),undefined);
  health.hermes(model,{error_surface:{provider:'gemini',layer:'provider',code:'quota_exhausted',window:'day'}});assert.equal(blockedFor(health.rows(),other)?.reason,'limit');assert.equal(blockedFor(health.rows(),'api:xai:grok-4.6'),undefined);
  health.clear('gemini',['limit'],Date.now());assert.equal(blockedFor(health.rows(),model),undefined);assert.equal(blockedFor(health.rows(),other),undefined);
 }finally{store.db.close();fs.rmSync(directory,{recursive:true,force:true});}
});

test('a Gemini limit Google does not name waits a minute, twice as long at each refusal the same Google day, never past the refill',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'tris-gemini-wait-')),store=new Store(path.join(directory,'chat.sqlite')),health=new AccountHealth(store);
 // 17:00 Pacific on 8 December: seven hours to the refill.
 const real=Date.now;let now=Date.UTC(2026,11,9,1);Date.now=()=>now;
 const model='api:gemini:gemini-4-neon',other='api:gemini:gemini-4-pro',refill=Date.UTC(2026,11,9,8);
 const refuse=(surface={})=>health.hermes(model,{error_surface:{provider:'gemini',layer:'provider',code:'model_quota_exhausted',window:'unknown',...surface}});
 try{
  assert.equal(googleRefill(now),refill);
  refuse({retry_after:2});const waits:number[]=[];
  while(now<refill){
   const row=blockedFor(health.rows(),model)!;waits.push((row.resetAt!-now)/60000);now=row.resetAt!;
   assert.equal(blockedFor(health.rows(),model),undefined,'it lifts at its time');if(now<refill)refuse();
  }
  assert.deepEqual(waits,[1,2,4,8,16,32,64,128,165],'nine refused requests until the refill');
  refuse();assert.equal(blockedFor(health.rows(),model)?.resetAt,now+60000,'Google\'s next day starts over at a minute');
  now+=1000;refuse();assert.equal(blockedFor(health.rows(),model)?.resetAt,now+120000);
  health.clear('gemini',['limit'],now);now+=1000;refuse();assert.equal(blockedFor(health.rows(),model)?.resetAt,now+60000,'Retry in Settings starts it over');
  health.hermes(model,{error_surface:{provider:'gemini',layer:'provider',code:'quota_exhausted',window:'unknown',retry_after:90}});
  assert.equal(blockedFor(health.rows(),other)?.resetAt,now+90000,'a longer delay from Google is kept, for the whole key');
 }finally{Date.now=real;store.db.close();fs.rmSync(directory,{recursive:true,force:true});}
});

test('Google refills at midnight Pacific through summer time, and a Gemini block saved with no end lifts at the first refill',()=>{
 assert.equal(googleRefill(Date.UTC(2026,11,9,3)),Date.UTC(2026,11,9,8),'winter');
 assert.equal(googleRefill(Date.UTC(2026,6,1,12)),Date.UTC(2026,6,2,7),'summer');
 assert.equal(googleRefill(Date.UTC(2026,2,7,20)),Date.UTC(2026,2,8,8),'the day summer time starts');
 assert.equal(googleRefill(Date.UTC(2026,2,8,12)),Date.UTC(2026,2,9,7),'the first summer day');
 assert.equal(googleRefill(Date.UTC(2026,9,31,20)),Date.UTC(2026,10,1,7),'the day summer time ends');
 assert.equal(googleRefill(Date.UTC(2026,10,1,12)),Date.UTC(2026,10,2,8),'the first winter day');
 assert.equal(googleRefill(Date.UTC(2026,11,31,20)),Date.UTC(2027,0,1,8),'the year turns');
 assert.equal(googleRefill(Date.UTC(2026,11,9,8)),Date.UTC(2026,11,10,8),'at a refill, the next one');
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'tris-gemini-old-')),store=new Store(path.join(directory,'chat.sqlite')),health=new AccountHealth(store);
 const model='api:gemini:gemini-4-neon';
 try{
  store.put('availability',{id:'gemini:limit:'+model,provider:'gemini',key:'limit',scope:model,reason:'limit',blocked:true,observedAt:Date.UTC(2026,11,8,1),resetAt:null});
  assert.equal(blockedFor(health.rows(),model,Date.UTC(2026,11,8,7))?.resetAt,Date.UTC(2026,11,8,8));
  assert.equal(limitReset(health.rows(),model,Date.UTC(2026,11,8,7)),Date.UTC(2026,11,8,8),'a message it stops waits for that refill');
  assert.equal(blockedFor(health.rows(),model,Date.UTC(2026,11,8,8)),undefined,'and goes then');
 }finally{store.db.close();fs.rmSync(directory,{recursive:true,force:true});}
});
