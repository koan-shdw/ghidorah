import test from 'node:test';
import assert from 'node:assert/strict';
import {VoiceLine,type LineEntry} from '../app/voice-line';

// Koan 2026-12-12: one voice for the whole app. Replies from every window wait in one line; one has the floor.
function setup(){
 const log:string[]=[],gone=new Set<number>();let changes=0;
 const line=new VoiceLine({play:(owner,entry)=>log.push(`play ${entry.id} in ${owner} from ${entry.from}`),yield:(owner,id)=>log.push(`yield ${id} in ${owner}`),drop:(owner,id)=>log.push(`drop ${id} in ${owner}`),changed:()=>changes++},owner=>!gone.has(owner));
 const entry=(id:string,owner:number,now=false):Omit<LineEntry,'from'|'piece'|'stopped'>=>({id,chatId:'chat-'+id,turnId:'turn-'+id,key:'turn:'+id,owner,pieces:['One.','Two.','Three.'],pictures:id==='a'?[{href:'shot.png',piece:1}]:[],voice:{},now,title:'Chat '+id,app:'App'});
 const take=()=>log.splice(0),names=()=>{const view=line.view();return {speaking:view.speaking?.id||'',waiting:view.waiting.map(row=>row.id),heard:view.heard.map(row=>row.id)};};
 return {line,log,gone,entry,take,names,changes:()=>changes};
}

test('replies from different windows are read one at a time, in the order they came, each once',()=>{
 const {line,entry,take,names}=setup();
 assert.equal(line.join(entry('a',1)),true);assert.equal(line.join(entry('b',2)),true);assert.equal(line.join(entry('c',1)),true);
 assert.equal(line.join(entry('b',3)),false,'a reply already in the line is not added by a second window');
 assert.deepEqual(take(),['play a in 1 from 0']);assert.deepEqual(names(),{speaking:'a',waiting:['b','c'],heard:[]});
 line.ended('a',2);assert.deepEqual(take(),[],'only the window that has the floor can end it');
 line.ended('a',1);assert.deepEqual(take(),['play b in 2 from 0']);
 line.ended('b',2);line.ended('c',1);
 assert.deepEqual(take(),['play c in 1 from 0']);assert.deepEqual(names(),{speaking:'',waiting:[],heard:['c','b','a']});
 const view=line.view();assert.deepEqual(view.heard[0],{id:'c',chatId:'chat-c',title:'Chat c',app:'App',pieces:3,pictures:0});assert.equal(view.heard[2].pictures,1);
});

test('recording takes the floor back; the reply waits at the front and carries on from the piece it was in',()=>{
 const {line,entry,take,names}=setup();
 line.join(entry('a',1));line.join(entry('b',2));line.progress('a',1,1);take();
 assert.equal(line.view().speaking!.piece,1);assert.deepEqual(line.view().speaking!.shown,[{href:'shot.png',piece:1}]);assert.equal(line.view().paused,null);
 line.hush(true);assert.deepEqual(take(),['yield a in 1']);assert.deepEqual(names(),{speaking:'',waiting:['a','b'],heard:[]});assert.equal(line.view().quiet,true);
 // While it waits, windows are still shown its words and the piece it stopped in.
 assert.deepEqual({id:line.view().paused!.id,piece:line.view().paused!.piece,text:line.view().paused!.text,turnId:line.view().paused!.turnId},{id:'a',piece:1,text:['One.','Two.','Three.'],turnId:'turn-a'});
 line.at('a',2,2);line.at('a',1,9);assert.equal(line.view().paused!.piece,1,'only its own window says where it stopped, and only a piece it has');
 line.at('a',1,2);assert.equal(line.view().paused!.piece,2);line.at('a',1,1);
 line.join(entry('c',3));assert.deepEqual(take(),[],'nothing starts while a window records');
 line.hush(false);assert.deepEqual(take(),['play a in 1 from 1']);assert.equal(line.view().speaking!.piece,1);assert.equal(line.view().paused,null);
 assert.deepEqual(names().waiting,['b','c']);
 // A window stopped at its very last sound may still say it finished: the reply does not wait on.
 line.hush(true);line.ended('a',1);assert.deepEqual(names(),{speaking:'',waiting:['b','c'],heard:['a']});
});

test('Hold the line, Skip, and hearing one now',()=>{
 const {line,entry,take,names}=setup();
 line.join(entry('a',1));line.join(entry('b',2));line.join(entry('c',3));take();
 line.hold(true);assert.deepEqual(take(),['yield a in 1']);assert.equal(line.view().held,true);
 line.ended('a',1,false);line.ended('a',2);assert.deepEqual(names().waiting,['a','b','c'],'a reply stopped by the hold waits on; another window cannot end it');
 // Hearing one now lets go of the hold: it jumps the line, and the others keep their order.
 assert.equal(line.play('c',9),true);assert.deepEqual(take(),['play c in 3 from 0']);assert.equal(line.view().held,false);assert.deepEqual(names().waiting,['a','b']);
 // Pressing another while one speaks: the speaker goes back to the front.
 assert.equal(line.play('b',9),true);assert.deepEqual(take(),['yield c in 3','play b in 2 from 0']);assert.deepEqual(names().waiting,['c','a']);
 line.skip();assert.deepEqual(take(),['yield b in 2','drop b in 2','play c in 3 from 0']);assert.deepEqual(names().heard,['b']);
 // A heard reply is read again from its start; with its own window gone, the window that asked reads it.
 line.ended('c',3);line.ended('a',1);take();
 assert.equal(line.play('b',9),true);assert.deepEqual(take(),['play b in 2 from 0']);line.ended('b',2);take();
 assert.equal(line.play('nobody',9),false);
});

test('Listen takes the floor at once, even while the line is held, and the line goes on after it',()=>{
 const {line,entry,take,names}=setup();
 line.join(entry('a',1));line.join(entry('b',2));take();
 line.join(entry('say',3,true));assert.deepEqual(take(),['yield a in 1','play say in 3 from 0']);assert.deepEqual(names().waiting,['a','b']);
 line.ended('say',3);assert.deepEqual(take(),['play a in 1 from 0']);
 line.hold(true);take();
 line.join(entry('say2',3,true));assert.deepEqual(take(),['play say2 in 3 from 0']);
 line.ended('say2',3);assert.deepEqual(take(),[],'the line stays held');
 line.hold(false);assert.deepEqual(take(),['play a in 1 from 0']);
});

test('Read in turn off: a reply waits until it is pressed. The reading speed is one of the offered ones',()=>{
 const {line,entry,take,names}=setup();
 line.inTurn(false);line.join(entry('a',1));line.join(entry('b',2));
 assert.deepEqual(take(),[]);assert.deepEqual(names(),{speaking:'',waiting:['a','b'],heard:[]});assert.equal(line.view().turns,false);
 line.play('b',9);assert.deepEqual(take(),['play b in 2 from 0']);line.ended('b',2);assert.deepEqual(take(),[],'the next one waits too');
 line.inTurn(true);assert.deepEqual(take(),['play a in 1 from 0']);
 line.speed(1.4);assert.equal(line.view().rate,1.4);line.speed(3);assert.equal(line.view().rate,1.4);
});

test('a window that closes takes its replies with it; switching Speak replies off empties the line',()=>{
 const {line,entry,gone,take,names}=setup();
 line.join(entry('a',1));line.join(entry('b',2));line.join(entry('c',1));line.join(entry('d',3));take();
 gone.add(1);line.release(1);assert.deepEqual(take(),['play b in 2 from 0']);assert.deepEqual(names(),{speaking:'b',waiting:['d'],heard:[]});
 // A window that went without a word is passed over when its turn comes.
 gone.add(3);line.ended('b',2);assert.deepEqual(take(),[]);assert.deepEqual(names().waiting,[]);
 // A heard reply whose window has gone is read by the window that asks for it.
 gone.add(2);assert.equal(line.play('b',7),true);assert.deepEqual(take(),['play b in 7 from 0']);
 line.join(entry('e',7));line.remove('e',8);assert.deepEqual(names().waiting,['e'],'a window removes only its own');
 line.clear();assert.deepEqual(take(),['yield b in 7','drop b in 7','drop e in 7']);assert.deepEqual(names(),{speaking:'',waiting:[],heard:[]});
});
