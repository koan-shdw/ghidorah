import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chatModel,route,standing} from '../app/routing';
test('a chat\'s own model is the one its latest message went to, placeholders left out',()=>{
 const turn=(model:string,created:number,more:object={})=>({model,created,status:'completed',text:'done',...more}) as any;
 assert.equal(chatModel([turn('a',1),turn('b',2,{status:'running',text:''})]),'b','a message still running counts');
 assert.equal(chatModel([turn('b',2),turn('a',1)]),'b','by time, not by position');
 assert.equal(chatModel([turn('a',1),turn('command:x',2,{command:{}}),turn('c',3,{automatic:true}),turn('d',4,{contextCommand:true})]),'a');
 assert.equal(chatModel([turn('a',1),turn('placeholder',2,{routePending:true}),turn('placeholder',3,{status:'needs-model'}),turn('placeholder',4,{status:'stopped',routeBy:'jev',text:''})]),'a','a message that never got its model names none');
 assert.equal(chatModel([turn('a',1),turn('b',2,{status:'stopped',routeBy:'jev',text:'Half an answer'})]),'b','one that was routed and then stopped counts');
 assert.equal(chatModel([]),null);
});
test('no-key Jev path respects explicit choice and uses only a prior eligible model identity',async()=>{
 assert.deepEqual(await route({selected:['deepseek-flash'],eligible:['deepseek-flash'],previous:null}),{model:'deepseek-flash',reason:'selected'});
 assert.deepEqual(await route({selected:[],eligible:['deepseek-flash'],previous:'deepseek-flash'}),{model:'deepseek-flash',reason:'previous'});
 // A message never waits for a pick: with nothing to go on, the first model in the chat that can answer does.
 assert.deepEqual(await route({selected:[],eligible:['deepseek-flash'],previous:null}),{model:'deepseek-flash',reason:'first-available'});
 await assert.rejects(route({selected:[],eligible:[],previous:'deepseek-flash'}),/Select a connected model/);
 assert.equal(standing({eligible:['deepseek-flash'],previous:null},false),null,'the caller may look for a model to wait for before the first one');
 // The chat's own model is the one its latest message went to, before the one that last answered in it.
 assert.deepEqual(await route({selected:[],eligible:['a','b','c'],latest:'b',previous:'a',appPrevious:'c'}),{model:'b',reason:'previous'});
 assert.deepEqual(await route({selected:[],eligible:['a','c'],latest:'b',previous:'a',appPrevious:'c'}),{model:'a',reason:'previous'});
 assert.deepEqual(standing({eligible:['c','d'],latest:'b',previous:'a',appPrevious:'d'}),{model:'d',reason:'app-previous'});
 assert.equal(standing({eligible:[],previous:'a'}),null);
 await assert.rejects(route({selected:['unavailable'],eligible:['deepseek-flash'],previous:'deepseek-flash'}));
 assert.equal((await route({selected:['deepseek-flash'],eligible:['deepseek-flash'],previous:null},async()=>{throw Error('Jev unavailable');})).model,'deepseek-flash');
 assert.deepEqual(await route({selected:[],eligible:['gpt-6-astra'],previous:'deepseek-flash',appPrevious:'gpt-6-astra'}),{model:'gpt-6-astra',reason:'app-previous'});
 await assert.rejects(route({selected:['deepseek-flash'],eligible:['gpt-6-astra'],previous:null,appPrevious:'gpt-6-astra'}),'An unavailable explicit choice must ask, not silently use the app fallback');
 assert.deepEqual((await route({selected:['a','b'],eligible:['a','b'],previous:'a'})).models,['a','b']);
 let calls=0;const picker=async()=>{calls++;return 'b';};
 assert.equal((await route({selected:['a'],eligible:['a','b'],previous:'b'},picker)).model,'a');
 await assert.rejects(route({selected:['missing'],eligible:['a','b'],previous:'b'},picker));assert.equal(calls,0);
 assert.equal((await route({selected:[],eligible:['a','b'],previous:'a'},picker)).model,'b');assert.equal(calls,1);
 await assert.rejects(route({selected:['a','b'],eligible:['a'],previous:'a'}));
});

// 2026-12-26: /compact and the summary dialog go to the model the chat talks to, not the one it was made with.
test('the model a chat talks to: always-used, then picked, then its latest message, then who answers',async()=>{
 const {talkingModel}=await import('../app/routing');
 const turn=(model:string,created:number,more:any={})=>({model,created,status:'completed',text:'done',...more}) as any;
 const pool=['claude-code:opus','gpt-6-astra','deepseek-flash'],turns=[turn('gpt-6-astra',1),turn('claude-code:opus',2),turn('deepseek-flash',3,{contextCommand:true})];
 assert.equal(talkingModel({pool},turns),'claude-code:opus','the latest message, a /compact row left out');
 assert.equal(talkingModel({pool,selectedModels:['gpt-6-astra']},turns),'gpt-6-astra','a pick for the next message leads');
 assert.equal(talkingModel({pool,lockedModel:'deepseek-flash',selectedModels:['gpt-6-astra']},turns),'deepseek-flash','the always-used model leads');
 assert.equal(talkingModel({pool},[],'gpt-6-astra'),'gpt-6-astra','a chat with no messages: who answers');
 assert.equal(talkingModel({pool:['gpt-6-astra']},turns),null,'a model no longer in the chat does not count');
});
