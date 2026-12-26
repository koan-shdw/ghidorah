import {test} from 'node:test';
import assert from 'node:assert/strict';
import {modelEfforts} from '../app/models';

// The levels each maker publishes for its newest models (read 2026-12-26). tests/test_effort_levels_match.py
// runs the same names through the engine, so a level shown here is a level sent.
const keys=(model:string)=>Object.keys(modelEfforts(model));
test('Gemini 4 shows each model\'s own thinking levels',()=>{
 for(const supplier of ['gemini','vertex']){
  assert.deepEqual(keys(`api:${supplier}:gemini-4-carbon`),['low','medium','high']);
  for(const id of ['gemini-4-neon','gemini-4-hydrogen','gemini-4-neon-preview'])assert.deepEqual(keys(`api:${supplier}:${id}`),['low','medium','high','xhigh'],id);
  assert.deepEqual(keys(`api:${supplier}:gemini-helium`),['minimal','low','medium','high','xhigh']);
  assert.deepEqual(keys(`api:${supplier}:gemini-4-argon`),['low','medium','high']);
 }
 assert.equal(modelEfforts('api:gemini:gemini-helium').minimal,'Minimal');
});
test('older Gemini keeps its levels, and Gemini 3.1 Pro gains Medium',()=>{
 assert.deepEqual(keys('api:gemini:gemini-3.1-pro-preview'),['low','medium','high']);
 assert.deepEqual(keys('api:gemini:gemini-3-pro-preview'),['low','high']);
 assert.deepEqual(keys('api:gemini:gemini-3-flash-preview'),['low','medium','high']);
 assert.deepEqual(modelEfforts('api:gemini:gemini-2.5-pro'),{high:'On'});
 assert.deepEqual(modelEfforts('api:gemini:gemini-4-neon-live'),{high:'On'},'a Live model takes no level');
});
test('GLM 5.3 and 5.4 show Low, High, Max; GLM 5.2 keeps High and Max',()=>{
 for(const id of ['glm-5.4','glm-5.4-flash','glm-5.3','GLM-5.3-Flash'])assert.deepEqual(keys('api:zai:'+id),['low','high','max'],id);
 assert.deepEqual(keys('api:zai:glm-5.2'),['high','max']);
 assert.deepEqual(modelEfforts('api:zai:glm-5'),{high:'On'});
});
test('Mistral Large 4 shows Low, Medium, High and Qwen4 shows Low, High, Extra high',()=>{
 for(const id of ['mistral-large-4','mistral-large-4-0','mistral-large-latest'])assert.deepEqual(keys('api:mistral:'+id),['low','medium','high'],id);
 assert.deepEqual(modelEfforts('api:alibaba:qwen4-max'),{low:'Low',high:'High',xhigh:'Extra high'});
 assert.deepEqual(keys('api:alibaba:qwen3-max'),['low','medium','high','xhigh'],'an older Qwen is unchanged');
 assert.deepEqual(keys('api:mistral:mistral-small-4'),['low','medium','high','xhigh'],'another Mistral model is unchanged');
});
