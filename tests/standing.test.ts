import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {mainSource} from './fixtures/main-source';
import {blockedFor,type Availability} from '../app/availability';
import {limitReset} from '../app/limit-pause';
import {providerFor} from '../app/models';
import {chatModel,standing} from '../app/routing';
import type {Chat,Turn} from '../app/types';

// Koan 2026-12-24: a message never waits for a model to be picked. With no pick of his and no picker switched on, the
// chat's own model answers; these are the main-process rules that decide which one that is.
const source=mainSource();
function main(name:string,env:Record<string,unknown>){
 let node:ts.Node|undefined;const visit=(n:ts.Node)=>{if(ts.isFunctionDeclaration(n)&&n.name?.getText(source)===name)node=n;ts.forEachChild(n,visit);};visit(source);assert.ok(node);
 return new Function(...Object.keys(env),ts.transpile(node.getText(source),{target:ts.ScriptTarget.ES2022})+';return '+name)(...Object.values(env));
}
const now=Date.now(),OPUS='claude-code:opus',GPT='gpt-5.5',DEEP='deepseek-flash';
const limit=(provider:string,resetAt:number|null=now+3600000):Availability=>({id:provider+':rate',provider,key:'rate',scope:'account',blocked:true,reason:'limit',resetAt,observedAt:now});
const turn=(model:string,created:number,over:Partial<Turn>={}):Turn=>({id:'t'+created,chatId:'c1',prompt:'Go on',text:'Done',reasoning:'',status:'completed',model,error:null,usage:null,created,...over});
const chat=(over:Partial<Chat>={}):Chat=>({id:'c1',title:'A chat',projectId:'p',created:1,updated:1,model:DEEP,pool:[DEEP,GPT,OPUS],...over}) as Chat;
type World={ready?:string[];connected?:string[];rows?:Availability[];claudeFirstCheck?:boolean};
const standingFor=(world:World)=>main('standingFor',{availableModels:()=>world.ready||[],connectedModels:()=>world.connected||world.ready||[],health:{rows:()=>world.rows||[]},claudeFirstCheck:!!world.claudeFirstCheck,limitReset,providerFor,chatModel,standing,appLastModel:()=>null}) as (chat:Chat,turns:Turn[],appPrevious?:string|null)=>{model:string;reason:string;waits?:boolean}|null;

test('standingFor: the chat\'s own model answers, then the app\'s last, then the first in the chat that can',()=>{
 const rule=standingFor({ready:[DEEP,GPT,OPUS]});
 assert.deepEqual(rule(chat(),[turn(GPT,1),turn(OPUS,2)],DEEP),{model:OPUS,reason:'previous'},'the model of its latest message');
 assert.deepEqual(rule(chat(),[],GPT),{model:GPT,reason:'app-previous'},'a new chat takes the model that answered last anywhere');
 assert.deepEqual(rule(chat(),[],null),{model:DEEP,reason:'first-available'},'nothing to go by: the first model in the chat that can answer');
 assert.deepEqual(rule(chat({pool:[GPT,OPUS]}),[],DEEP),{model:GPT,reason:'first-available'},'the app\'s last model is not in this chat');
 assert.deepEqual(rule(chat(),[turn(OPUS,1),turn(GPT,2,{status:'needs-model',text:''})],null),{model:OPUS,reason:'previous'},'a message still waiting for a model has none of its own yet');
 assert.deepEqual(rule(chat(),[turn(OPUS,1),turn(GPT,2,{contextSnapshot:{turnId:'t1',status:'completed'}} as Partial<Turn>)],null),{model:OPUS,reason:'previous'},'the note a file restore leaves is not a message');
 assert.equal(standingFor({ready:[]})(chat(),[turn(OPUS,1)],null),null,'no model in the chat can answer');
 assert.equal(standingFor({ready:[GPT]})(chat({pool:[OPUS]}),[],null),null,'the one that can answer is not in the chat');
});

test('standingFor: a usage limit with a reset ahead is a wait on the chat\'s model, not a move to another',()=>{
 const limited=standingFor({ready:[DEEP,GPT],rows:[limit('claude-code')]});
 assert.deepEqual(limited(chat(),[turn(OPUS,1)],null),{model:OPUS,reason:'previous',waits:true},'the chat\'s own model is limited: its message waits for the reset');
 assert.deepEqual(limited(chat(),[turn(GPT,1)],OPUS),{model:GPT,reason:'previous'},'the chat\'s own model can answer: no wait');
 assert.deepEqual(limited(chat(),[],OPUS),{model:OPUS,reason:'app-previous',waits:true},'a new chat waits on the app\'s limited model before taking the first that can answer');
 assert.deepEqual(standingFor({ready:[],rows:[limit('claude-code')]})(chat({pool:[OPUS]}),[turn(OPUS,1)],null),{model:OPUS,reason:'previous',waits:true},'nothing else can answer: still a wait, not a refusal');
 assert.deepEqual(standingFor({ready:[DEEP,GPT],rows:[limit('claude-code',null)]})(chat(),[turn(OPUS,1)],null),{model:DEEP,reason:'first-available'},'a limit with no reset time is not a wait: another model answers');
});

test('standingFor: while Claude\'s first check of the run is going, a chat on a Claude model stays on it',()=>{
 const starting=standingFor({ready:[DEEP,GPT],connected:[DEEP,GPT,OPUS],claudeFirstCheck:true});
 assert.deepEqual(starting(chat(),[turn(OPUS,1)],null),{model:OPUS,reason:'previous',waits:true});
 assert.deepEqual(starting(chat(),[turn(GPT,1)],null),{model:GPT,reason:'previous'},'a chat on another model is not held by Claude starting');
 assert.deepEqual(standingFor({ready:[DEEP,GPT],connected:[DEEP,GPT,OPUS]})(chat(),[turn(OPUS,1)],null),{model:DEEP,reason:'first-available'},'the check is over and Claude cannot answer: another model does');
 assert.deepEqual(standingFor({ready:[DEEP,GPT],connected:[DEEP,GPT],claudeFirstCheck:true})(chat(),[turn(OPUS,1)],null),{model:DEEP,reason:'first-available'},'Claude is not connected at all: nothing to wait for');
});

test('the picker is off until it is switched on, and the lit model is shown only when nothing picks for the chat',()=>{
 const pickerOn=(rows:object[])=>main('pickerOn',{store:{all:()=>rows}})();
 assert.equal(pickerOn([]),false,'a new install');
 assert.equal(pickerOn([{id:'decision-engine',engine:'jev'}]),false,'a row saved before the switch has none: off');
 assert.equal(pickerOn([{id:'decision-engine',engine:'jev',on:false}]),false);
 assert.equal(pickerOn([{id:'decision-engine',engine:'kev',on:true}]),true);
 const classifierActive=(on:boolean,connected:boolean)=>main('classifierActive',{pickerOn:()=>on,pickerConnected:()=>connected,decisionEngine:()=>'jev'})();
 assert.deepEqual([classifierActive(true,true),classifierActive(true,false),classifierActive(false,true)],[true,false,false],'it picks only when switched on and connected');
 const world=(picks:boolean)=>({picks,ready:[GPT],appPrevious:null});
 const shown=(selector:string|null,picks:boolean)=>main('standingShown',{chatSelector:()=>selector,standingWorld:()=>world(picks),standingFor:()=>({model:GPT,reason:'previous'})})(chat(),[]);
 assert.deepEqual([shown(null,false),shown(null,true),shown(OPUS,false)],[GPT,null,null],'a picker, or a model on select duty, picks instead: no chip is lit for it');
 assert.equal(main('standingShown',{chatSelector:()=>null,standingWorld:()=>world(false),standingFor:()=>null})(chat(),[]),null,'nothing can answer');
 // Read once for every chat in a snapshot: the same answer as asking chat by chat.
 const asked:unknown[][]=[];main('standingShown',{chatSelector:()=>null,standingWorld:()=>{throw Error('read again');},standingFor:(...args:unknown[])=>{asked.push(args.slice(2));return null;}})(chat(),[],{picks:false,ready:[DEEP],appPrevious:OPUS});
 assert.deepEqual(asked,[[OPUS,[DEEP]]]);
});

test('restand: a waiting message whose model cannot take it goes to the chat\'s next model, and says so',()=>{
 const run=(world:World&{unreadable?:string[];earlier?:Turn[]},message:Turn,own=chat(),attachments=false)=>{
  const saved:object[]=[],routes:object[]=[];
  main('restand',{health:{rows:()=>world.rows||[]},inputMismatch:(row:Turn)=>world.unreadable?.includes(row.model)?'cannot read it':'',blockedFor,limitReset,availableModels:()=>world.ready||[],chatModel,standing,appLastModel:()=>null,
   store:{where:()=>[...(world.earlier||[]),message],update:(_kind:string,_id:string,patch:object)=>saved.push(patch),transaction:(work:()=>void)=>work()},modelLabel:(model:string)=>model,claude:{models:[]},recordRoute:(_id:string,route:object)=>routes.push(route)})(own,message,attachments);
  return {model:message.model,notice:message.routeNotice,saved,routes};
 };
 const waiting=(model:string,over:Partial<Turn>={})=>turn(model,9,{status:'queued',text:'',...over});
 const blocked=[limit('claude-code',null)];
 assert.deepEqual(run({ready:[DEEP,GPT],rows:blocked,earlier:[turn(GPT,1)]},waiting(OPUS)),{model:GPT,notice:OPUS+' cannot take this message. '+GPT+' answers.',saved:[{model:GPT,effort:'high',routeNotice:OPUS+' cannot take this message. '+GPT+' answers.'}],routes:[{model:GPT,previous:OPUS,reason:'replacement'}]},'blocked with no reset: the chat\'s earlier model answers');
 assert.equal(run({ready:[DEEP,GPT],rows:[limit('claude-code')]},waiting(OPUS)).model,OPUS,'a limit with a reset ahead: the message waits for it');
 assert.equal(run({ready:[DEEP,GPT,OPUS]},waiting(OPUS)).model,OPUS,'its model can take it: left alone');
 assert.equal(run({ready:[DEEP,GPT],rows:blocked},waiting(OPUS,{requestedModels:[OPUS]})).model,OPUS,'a model he picked for this message is never replaced');
 assert.equal(run({ready:[DEEP,GPT],rows:blocked},waiting(OPUS,{routePending:true})).model,OPUS,'a message a picker is still choosing for');
 assert.equal(run({ready:[DEEP,GPT],rows:blocked},waiting(OPUS),chat({parentChatId:'c0'})).model,OPUS,'a parallel model\'s own chat keeps its model');
 assert.equal(run({ready:[],rows:blocked},waiting(OPUS)).model,OPUS,'nothing else can answer: the model check says so as before');
 assert.equal(run({ready:[DEEP,GPT],rows:blocked},waiting(OPUS),chat({pool:[GPT]})).model,GPT,'only models in the chat');
 // Attachments are read at dispatch only, when the files are known.
 assert.equal(run({ready:[DEEP,GPT,OPUS],unreadable:[DEEP]},waiting(DEEP),chat(),true).model,GPT,'its model cannot read the attached file: the next one that can');
 assert.equal(run({ready:[DEEP,GPT,OPUS],unreadable:[DEEP,GPT,OPUS]},waiting(DEEP),chat(),true).model,DEEP,'none can read it: the model check asks, as before');
 assert.equal(run({ready:[DEEP,GPT,OPUS],unreadable:[DEEP]},waiting(DEEP),chat(),false).model,DEEP,'before dispatch the files are not checked');
 assert.equal(run({ready:[DEEP,GPT],rows:[]},waiting(OPUS),chat({pool:[DEEP,GPT]})).model,DEEP,'its model left the chat: the first that can answer');
});
