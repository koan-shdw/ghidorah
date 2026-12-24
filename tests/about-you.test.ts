import test from 'node:test';
import assert from 'node:assert/strict';
import {aboutYouAnswers,aboutYouChanges,aboutYouLines,workStyles} from '../app/about-you';
import {memorySize} from '../app/memory-settings';
import {memoryLimits} from '../app/project-memory';
import {STEPS,wizardSummary} from '../app/wizard';

// Koan 2026-12-24 (version 2 of the mockup): three questions, each answer one line every chat reads.
test('each answer saves one line, in the order of the questions, and an empty answer saves none',()=>{
 assert.deepEqual(aboutYouLines({name:' Sam ',work:'I build  desktop tools\nfor film crews.',styles:['voice','short']}),
  ['Goes by Sam.','About their work, in their own words: “I build desktop tools for film crews.”','Likes replies short and plain, with the detail when asked.','Often talks by voice and plays replies aloud.']);
 assert.deepEqual(aboutYouLines({name:'',work:'',styles:[]}),[]);
 assert.deepEqual(aboutYouLines(undefined),[]);
 assert.deepEqual(aboutYouLines({name:'Sam.',work:'',styles:['nothing-like-this']}),['Goes by Sam.']);
});
test('answers are kept trimmed, one line each, with only the ways of working the app offers',()=>{
 assert.deepEqual(aboutYouAnswers({name:'x'.repeat(100),work:'a\n\nb',styles:['one','made-up','short'],extra:1}),{name:'x'.repeat(60),work:'a b',styles:['short','one']});
 assert.deepEqual(aboutYouAnswers(null),{name:'',work:'',styles:[]});
 // A line is a fact about the user, written so a model reads it as one; none tells a model what it must never do.
 for(const style of workStyles)assert.doesNotMatch(style.line,/\b(never|don't|do not|must not)\b/i,style.line);
});
test('answering again replaces the lines the last answers saved and leaves every other line',()=>{
 const before=aboutYouLines({name:'Sam',work:'',styles:['voice']}),next=aboutYouLines({name:'Samira',work:'',styles:['voice','one']});
 const saved=['Projects live in D:/Work.',...before];
 assert.deepEqual(aboutYouChanges(before,next,saved),[{action:'remove',old:'Goes by Sam.'},{action:'add',content:'Goes by Samira.'},{action:'add',content:'Likes one question at a time.'}]);
 // A line the user changed by hand since is no longer the answer's line: it stays.
 assert.deepEqual(aboutYouChanges(before,next,['Goes by Sam, or Sammy.','Often talks by voice and plays replies aloud.']),[{action:'add',content:'Goes by Samira.'},{action:'add',content:'Likes one question at a time.'}]);
 assert.deepEqual(aboutYouChanges(before,before,saved),[]);
});
test('setup asks about you after Voice, and the summary says what was saved',()=>{
 const order=STEPS.map(step=>step.id);
 assert.equal(order.indexOf('about-you'),order.indexOf('voice')+1);
 assert.equal(STEPS.find(step=>step.id==='about-you')!.page,'memory');
 const fresh:any={connected:false,providerStatus:'Not connected',codex:{connected:false,status:'Not connected'},claude:{connected:false,status:'Claude Code not installed'},jev:{connected:false,status:'Not connected'},apiProviders:[],alwaysOn:{startWithWindows:false},remote:{enabled:false}};
 const row=(state:any)=>wizardSummary(state).find(row=>row.name==='About you')!;
 assert.deepEqual([row(fresh).outcome,row(fresh).page,row(fresh).action],['skipped','memory','Open Memory']);
 assert.deepEqual([row({...fresh,aboutYou:{name:'Sam',work:'',styles:[]}}).outcome,row({...fresh,aboutYou:{name:'Sam',work:'',styles:[]}}).detail],['connected','1 line saved. Every chat reads it.']);
 assert.equal(row({...fresh,aboutYou:{name:'Sam',work:'',styles:['voice']}}).detail,'2 lines saved. Every chat reads them.');
});
test('the meter counts a layer the way its file is written, against the limits Hermes is given',()=>{
 assert.equal(memorySize([]),0);
 assert.equal(memorySize(['abc','de']),'abc\n§\nde'.length);
 assert.deepEqual(memoryLimits,{user:4000,memory:8000});
});
