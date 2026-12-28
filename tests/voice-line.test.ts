import test from 'node:test';
import assert from 'node:assert/strict';
import {VoiceLine,type LineEntry} from '../app/voice-line';

// Koan 2026-12-12: one voice for the whole app. Replies from every window wait in one line; one has the floor.
function setup(){
 const log:string[]=[],gone=new Set<number>();let changes=0;
 const line=new VoiceLine({play:(owner,entry)=>log.push(`play ${entry.id} in ${owner} from ${entry.from}`),yield:(owner,id)=>log.push(`yield ${id} in ${owner}`),drop:(owner,id)=>log.push(`drop ${id} in ${owner}`),changed:()=>changes++},owner=>!gone.has(owner));
 const entry=(id:string,owner:number,now=false,chatId='chat-'+id):Omit<LineEntry,'from'|'piece'|'stopped'>=>({id,chatId,turnId:'turn-'+id,key:'turn:'+id,owner,pieces:['One.','Two.','Three.'],pictures:id==='a'?[{href:'shot.png',piece:1}]:[],voice:{},now,title:'Chat '+id,app:'App'});
 const take=()=>log.splice(0),names=()=>{const view=line.view();return {speaking:view.speaking?.id||'',waiting:view.waiting.map(row=>row.id),heard:view.heard.map(row=>row.id)};},aside=()=>line.view().aside.map(row=>row.id);
 return {line,log,gone,entry,take,names,aside,changes:()=>changes};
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
 const {line,entry,take,names,aside}=setup();
 line.join(entry('a',1));line.join(entry('b',2));line.join(entry('c',3));take();
 line.hold(true);assert.deepEqual(take(),['yield a in 1']);assert.equal(line.view().held,true);
 line.ended('a',1,false);line.ended('a',2);assert.deepEqual(names().waiting,['a','b','c'],'a reply stopped by the hold waits on; another window cannot end it');
 // Hearing one now lets go of the hold: it jumps the line, and the others keep their order.
 assert.equal(line.play('c',9),true);assert.deepEqual(take(),['play c in 3 from 0']);assert.equal(line.view().held,false);assert.deepEqual(names().waiting,['a','b']);
 // Pressing another while one speaks: the speaker is set aside, half heard, and does not come back by itself.
 assert.equal(line.play('b',9),true);assert.deepEqual(take(),['yield c in 3','play b in 2 from 0']);assert.deepEqual(names().waiting,['a']);assert.deepEqual(aside(),['c']);
 line.skip();assert.deepEqual(take(),['yield b in 2','drop b in 2','play a in 1 from 0']);assert.deepEqual(names().heard,['b']);
 // A heard reply is read again from its start; with its own window gone, the window that asked reads it.
 line.ended('c',3);line.ended('a',1);take();assert.deepEqual(aside(),[],'a window that says a set-aside reply finished ends it');
 assert.equal(line.play('b',9),true);assert.deepEqual(take(),['play b in 2 from 0']);line.ended('b',2);take();
 assert.equal(line.play('nobody',9),false);
});

// Koan 2026-12-12: switching chats in the Room stops whoever is talking; a chat remembers where he got to.
test('turning to another chat sets the speaker aside; its chat pressed again picks up where it was left',()=>{
 const {line,entry,take,names,aside}=setup();
 line.join(entry('a',1));line.join(entry('b',2));line.join(entry('c',3));line.progress('a',1,1);take();
 assert.equal(line.play('b',9),true);assert.deepEqual(take(),['yield a in 1','play b in 2 from 0']);assert.deepEqual(aside(),['a']);assert.deepEqual(names().waiting,['c']);
 line.at('a',1,2);   // its window says it was in the third piece when it stopped
 line.ended('b',2);assert.deepEqual(take(),['play c in 3 from 0'],'the line goes on with those waiting; the one set aside stays aside');
 // Turning to a chat with nothing to read just stops the voice.
 line.away();assert.deepEqual(take(),['yield c in 3']);assert.deepEqual(names(),{speaking:'',waiting:[],heard:['b']});assert.deepEqual(aside(),['c','a']);
 line.away();assert.deepEqual(take(),[],'with nobody speaking there is nothing to stop');
 assert.equal(line.play('a',9),true);assert.deepEqual(take(),['play a in 1 from 2']);assert.deepEqual(aside(),['c']);
 // Play again: from the start, also for the one speaking.
 assert.equal(line.play('a',9,true),true);assert.deepEqual(take(),['yield a in 1','play a in 1 from 0']);assert.equal(line.view().speaking!.piece,0);
 assert.equal(line.play('a',9),false,'pressing the one speaking changes nothing');
 line.progress('a',1,2);assert.equal(line.play('c',9,true),true);assert.deepEqual(take(),['yield a in 1','play c in 3 from 0']);assert.deepEqual(aside(),['a']);
 line.ended('c',3);take();assert.deepEqual(names().heard,['c','b']);
 // A newer reply from a chat takes the place of the one of its replies set aside.
 line.inTurn(false);assert.equal(line.join(entry('a2',1,false,'chat-a')),true);assert.deepEqual(take(),['drop a in 1']);assert.deepEqual(aside(),[]);assert.deepEqual(names().waiting,['a2']);
 line.inTurn(true);assert.deepEqual(take(),['play a2 in 1 from 0']);
 // With others waiting, turning away lets the next one speak. A voice sample turned away from simply ends.
 line.join(entry('d',2));line.away();assert.deepEqual(take(),['yield a2 in 1','play d in 2 from 0']);assert.deepEqual(aside(),['a2']);
 line.join(entry('sample',3,true,''));assert.deepEqual(take(),['yield d in 2','play sample in 3 from 0']);
 line.away();assert.deepEqual(take(),['yield sample in 3','drop sample in 3','play d in 2 from 0']);assert.deepEqual(aside(),['a2']);
 // Its window going takes a set-aside reply with it; switching Speak replies off drops the rest.
 line.release(1);assert.deepEqual(aside(),[]);
 line.play('c',9);line.away();take();assert.deepEqual(aside(),['c','d']);line.clear();assert.deepEqual(take(),['drop c in 3','drop d in 2']);assert.deepEqual(aside(),[]);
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
 // Koan 2026-12-13: the speed button changed nothing he could hear. Whoever is speaking starts the piece it is in
 // again at the new speed; with nobody speaking, nothing is played.
 assert.deepEqual(take(),['yield a in 1','play a in 1 from 0']);
 line.progress('a',1,2);line.speed(1);assert.deepEqual(take(),['yield a in 1','play a in 1 from 2']);assert.equal(line.view().speaking!.piece,2);
 line.speed(1);assert.deepEqual(take(),[],'the same speed again changes nothing');
 line.ended('a',1);line.speed(1.2);assert.deepEqual(take(),[]);assert.equal(line.view().rate,1.2);
});

// Koan 2026-12-13: a Skip on the big chat, and talking to a chat, end that chat's reply wherever it is in the line.
test('done with a chat: its reply, speaking, half heard or waiting, counts as heard and the next one starts',()=>{
 const {line,entry,take,names,aside}=setup();
 line.join(entry('a',1));line.join(entry('b',2));line.join(entry('c',3));take();
 assert.equal(line.done('chat-a'),true);assert.deepEqual(take(),['yield a in 1','drop a in 1','play b in 2 from 0']);assert.deepEqual(names(),{speaking:'b',waiting:['c'],heard:['a']});
 // One left half heard, and one still waiting.
 line.play('c',9);take();assert.deepEqual(aside(),['b']);
 assert.equal(line.done('chat-b'),true);assert.deepEqual(take(),['drop b in 2']);assert.deepEqual(aside(),[]);assert.deepEqual(names(),{speaking:'c',waiting:[],heard:['b','a']});
 line.join(entry('d',1));assert.equal(line.done('chat-d'),true);assert.deepEqual(take(),['drop d in 1']);assert.deepEqual(names(),{speaking:'c',waiting:[],heard:['d','b','a']});
 // While a window records, the reply the floor was taken back from is ended without the next one starting.
 line.join(entry('e',2));line.hush(true);take();assert.deepEqual(names().waiting,['c','e']);
 assert.equal(line.done('chat-c'),true);assert.deepEqual(take(),['drop c in 3']);assert.equal(line.view().paused,null);
 line.hush(false);assert.deepEqual(take(),['play e in 2 from 0']);
 // Two replies of one chat: both leave, and the newer one is the one Play again reads.
 line.join(entry('f',1,false,'chat-e'));assert.equal(line.done('chat-e'),true);assert.deepEqual(take(),['yield e in 2','drop e in 2','drop f in 1']);assert.equal(names().heard[0],'f');
 assert.equal(line.done('chat-e'),false);assert.equal(line.done(''),false);assert.equal(line.done('nobody'),false);
});

// Koan 2026-12-13: a reply he had talked over carried on, and the chat's next reply waited until it had finished. The
// latest one should play.
test('a chat\'s newer reply takes the place of its older one that the owner broke into',()=>{
 const {line,entry,take,names}=setup();
 // He records over a reply; it carries on afterwards. The chat's next reply then takes the floor from it.
 line.join(entry('a',1));line.join(entry('b',2));line.progress('a',1,1);take();
 line.hush(true);line.hush(false);assert.deepEqual(take(),['yield a in 1','play a in 1 from 1']);
 line.join(entry('a2',1,false,'chat-a'));assert.deepEqual(take(),['yield a in 1','drop a in 1','play a2 in 1 from 0']);assert.deepEqual(names(),{speaking:'a2',waiting:['b'],heard:[]});
 // While he is still recording, the older one waits at the front: the newer one takes that place.
 line.hush(true);take();assert.deepEqual(names().waiting,['a2','b']);
 line.join(entry('a3',1,false,'chat-a'));assert.deepEqual(take(),['drop a2 in 1']);assert.deepEqual(names().waiting,['a3','b']);
 line.hush(false);assert.deepEqual(take(),['play a3 in 1 from 0']);
 // A reply nobody broke into keeps its turn: the chat's next one waits behind it, and one not started is not lost.
 line.join(entry('a4',1,false,'chat-a'));assert.deepEqual(take(),[]);assert.deepEqual(names(),{speaking:'a3',waiting:['b','a4'],heard:[]});
 line.join(entry('b2',2,false,'chat-b'));assert.deepEqual(names().waiting,['b','a4','b2']);
 // Listen by hand is not a newer reply: the one speaking waits at the front, as before.
 line.hold(true);line.hold(false);take();
 line.join(entry('say',3,true,'chat-a'));assert.deepEqual(take(),['yield a3 in 1','play say in 3 from 0']);assert.deepEqual(names().waiting,['a3','b','a4','b2']);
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

test('a muted chat waits in the line until it is pressed; the others go on past it (Koan 2026-12-19)',()=>{
 const {line,entry,take,names}=setup();
 line.mute(['chat-a']);take();
 line.join(entry('a',1));line.join(entry('b',1));
 assert.deepEqual(take(),['play b in 1 from 0'],'the muted reply is passed over');assert.deepEqual(names(),{speaking:'b',waiting:['a'],heard:[]});
 line.ended('b',1);assert.deepEqual(take(),[],'nothing else is read by itself');assert.deepEqual(names().waiting,['a']);
 line.play('a',1);assert.deepEqual(take(),['play a in 1 from 0'],'a press plays it');
 line.ended('a',1);line.join(entry('c',1));line.mute(['chat-a','chat-c']);take();line.mute([]);assert.deepEqual(take(),[],'c was already speaking before it was muted');
});

// Koan 2026-12-28: a muted chat's waiting reply counted as somebody about to speak, so the Room held the line when a
// quiet card was pressed and said no update lines for as long as it waited.
test('the line says who speaks next by itself, and a reply that waits for a press is not it',()=>{
 const {line,entry,names}=setup();
 line.join(entry('a',1));line.join(entry('b',1));line.join(entry('c',1));
 assert.equal(line.view().next,'b');
 line.mute(['chat-b']);assert.equal(line.view().next,'c','a muted chat is passed over');
 line.only('chat-a');assert.equal(line.view().next,'','with a chat open in the Room the others wait until it is closed');
 line.only('');line.inTurn(false);assert.equal(line.view().next,'','off Read in turn nobody speaks by himself');
 line.inTurn(true);line.hold(true);assert.equal(line.view().next,'','nor while the line is held');
 line.hold(false);line.mute(['chat-a','chat-b','chat-c']);line.ended('a',1);
 assert.deepEqual(names(),{speaking:'',waiting:['b','c'],heard:['a']});assert.equal(line.view().next,'','two wait, both for a press: nobody is about to speak');
});

// Koan 2026-12-22, his pick: version 2 of the Room mockup. Chats put their hand up and speak by themselves in turn:
// those stopped on him first, then those with news.
test('a chat stopped on the owner speaks before those that only have news',()=>{
 const {line,entry,take,names}=setup();
 line.join({...entry('a',1),at:100});line.join(entry('b',2));line.join(entry('c',3));take();
 line.join({...entry('ask',4),urgent:true,at:200});assert.deepEqual(names().waiting,['ask','b','c'],'before the news, not before the one speaking');
 line.join({...entry('ask2',5),urgent:true});assert.deepEqual(names().waiting,['ask','ask2','b','c'],'behind an urgent one that waited longer');
 const view=line.view();
 assert.deepEqual([view.speaking!.at,view.waiting[0].urgent,view.waiting[0].at,view.waiting[2].urgent,view.waiting[2].at],[100,true,200,undefined,undefined],'windows are told which are urgent and since when each waits');
 // A reply the owner broke into keeps the front: he was in the middle of it.
 line.hush(true);take();assert.deepEqual(names().waiting,['a','ask','ask2','b','c']);
 line.join({...entry('ask3',6),urgent:true});assert.deepEqual(names().waiting,['a','ask','ask2','ask3','b','c']);
 line.hush(false);assert.deepEqual(take(),['play a in 1 from 0']);
 line.ended('a',1);assert.deepEqual(take(),['play ask in 4 from 0']);
});

test('the line rests a moment between two speakers, when it is given a way to wait',()=>{
 const log:string[]=[],rests:(()=>void)[]=[];let changes=0;
 const line=new VoiceLine({play:(owner,entry)=>log.push('play '+entry.id),yield:(owner,id)=>log.push('yield '+id),drop:(owner,id)=>log.push('drop '+id),changed:()=>changes++},()=>true,then=>rests.push(then));
 const entry=(id:string,now=false):Omit<LineEntry,'from'|'piece'|'stopped'>=>({id,chatId:'chat-'+id,turnId:'',key:'',owner:1,pieces:['One.'],pictures:[],voice:{},now,title:'',app:''});
 const take=()=>log.splice(0);
 line.join(entry('a'));line.join(entry('b'));line.join(entry('c'));assert.deepEqual(take(),['play a'],'the first one starts at once');
 line.ended('a',1);assert.deepEqual(take(),[],'the next one waits for the rest');assert.equal(line.view().speaking,null);assert.equal(rests.length,1);
 const before=changes;rests.shift()!();assert.deepEqual(take(),['play b']);assert.ok(changes>before,'windows are told when the rest is over');
 // Hearing one by hand ends the rest; the old rest, when it comes, starts nobody else and does not cut the next rest short.
 line.ended('b',1);line.join(entry('say',true));assert.deepEqual(take(),['play say']);
 line.ended('say',1);assert.equal(rests.length,2);rests.shift()!();assert.deepEqual(take(),[],'the rest after the one heard by hand still runs');
 rests.shift()!();assert.deepEqual(take(),['play c']);
 // Skip and Hold the line do not rest: he asked for the next thing himself.
 line.join(entry('d'));line.skip();assert.deepEqual(take(),['yield c','drop c','play d']);
 // With nobody waiting there is nothing to rest before: the next reply to come starts at once.
 line.ended('d',1);assert.equal(rests.length,0);line.join(entry('e'));assert.deepEqual(take(),['play e']);
});

test('with a chat open in the Room only that chat speaks by itself; the others wait until it is closed',()=>{
 const {line,entry,take,names}=setup();
 line.only('chat-b');line.join(entry('a',1));line.join(entry('b',2));line.join(entry('c',3));
 assert.deepEqual(take(),['play b in 2 from 0']);assert.deepEqual(names().waiting,['a','c']);
 line.ended('b',2);assert.deepEqual(take(),[],'the others keep waiting');
 assert.equal(line.play('c',9),true);assert.deepEqual(take(),['play c in 3 from 0'],'a press still plays any of them');line.ended('c',3);
 line.only('chat-b');assert.deepEqual(take(),[],'the same chat again changes nothing');
 line.only('');assert.deepEqual(take(),['play a in 1 from 0'],'closed, the line goes on');
});

test('turning to a quiet chat holds the line; a reply that was answered leaves it unread',()=>{
 const {line,entry,take,names,aside}=setup();
 line.join(entry('a',1));line.join(entry('b',2));line.join(entry('c',3));line.progress('a',1,1);take();
 line.away(true);assert.deepEqual(take(),['yield a in 1'],'nobody starts in its place');assert.equal(line.view().held,true);assert.deepEqual(aside(),['a']);assert.deepEqual(names().waiting,['b','c']);
 line.away(true);assert.deepEqual(take(),[],'held already, with nobody speaking');
 // Answered: it leaves wherever it is, and is not kept as heard.
 assert.equal(line.gone('b'),true);assert.deepEqual(take(),['drop b in 2']);assert.equal(line.gone('a'),true);assert.deepEqual(take(),['drop a in 1']);assert.deepEqual(aside(),[]);
 assert.equal(line.gone('nobody'),false);
 line.hold(false);assert.deepEqual(take(),['play c in 3 from 0']);
 line.join(entry('d',1));assert.equal(line.gone('c'),true);assert.deepEqual(take(),['yield c in 3','drop c in 3','play d in 1 from 0'],'the one speaking stops and the next one starts');
 assert.deepEqual(names().heard,[]);
 // With nothing speaking and the line free, turning away holds it too, so a waiting chat does not start over him.
 line.ended('d',1);line.inTurn(false);line.join(entry('e',1));line.away(true);assert.equal(line.view().held,true);
});

// 2026-12-24, found beside the chats missing from the Room: turning to a chat in the Room holds the line for him;
// closed without a word, the Room left it held, and replies then waited unread in every window.
test('a line held only by turning to a chat is let go when the Room closes; Hold the line stays held',()=>{
 const {line,entry,take}=setup();
 line.join(entry('a',1));line.join(entry('b',2));take();
 line.away(true);take();assert.equal(line.view().held,true);
 line.left();assert.equal(line.view().held,false);assert.deepEqual(take(),['play b in 2 from 0'],'the next reply is read again');
 line.left();assert.deepEqual(take(),[],'nothing more to let go');
 // His own Hold the line outlives the Room, whether he turned to a chat after it or before it.
 line.hold(true);assert.deepEqual(take(),['yield b in 2']);line.away(true);line.left();assert.equal(line.view().held,true);
 line.hold(false);take();line.away(true);line.hold(true);line.left();assert.equal(line.view().held,true,'held by turning, then by Hold the line');
 // Hearing a reply lets the line go, so there is nothing left for the Room's closing to undo.
 line.hold(false);line.away(true);assert.equal(line.play('a',9),true);line.hold(true);line.left();assert.equal(line.view().held,true);
});

test('a chat\'s reply is found wherever it is in the line, so Play reads the one on the stage (Koan 2026-12-19)',()=>{
 const {line,entry}=setup();
 line.join(entry('a',1));line.join(entry('b',1,false,'chat-a'));
 assert.equal(line.entryOf('chat-a','turn-a'),'a');assert.equal(line.entryOf('chat-a','turn-b'),'b');
 line.done('chat-a');assert.equal(line.entryOf('chat-a','turn-b'),'b','heard, it is still found');assert.equal(line.entryOf('chat-a','turn-a'),'','an older reply heard before is not');
 assert.equal(line.entryOf('chat-a',''),'');assert.equal(line.entryOf('','turn-b'),'');
});
