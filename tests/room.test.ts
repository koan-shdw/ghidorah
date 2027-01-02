import test from 'node:test';
import assert from 'node:assert/strict';
import {askWords,holdSeat,modelSummary,NO_PLACES,pickRoomModel,roomActive,roomAsk,roomAsked,roomChats,roomDoing,roomLast,roomModels,roomPlaces,roomSaid,roomSince,roomTiles,roomWriting,stillOut,takeOut,type RoomPlaces,type RoomView} from '../app/room';
import {pieceSpans,replyLinks} from '../app/room-words';
import {spokenPictures,spokenPieces} from '../app/spoken-text';
import type {Chat,Turn} from '../app/types';
import type {LineRow,LineSpoken,LineView} from '../app/voice-line';
import {Store} from '../app/store';
import ts from 'typescript';
import {mainSource} from './fixtures/main-source';

// Koan 2026-12-12: the Room, one window for every chat's voice.
const chat=(id:string,updated:number,extra:Partial<Chat>={})=>({id,title:'Chat '+id,projectId:'p',created:1,updated,...extra}) as Chat;
const turn=(chatId:string,status:string,created=5)=>({id:chatId+'-'+status,chatId,status,created,prompt:'',text:''}) as unknown as Turn;
const row=(id:string,chatId:string):LineRow=>({id,chatId,title:'Chat '+chatId,app:'',pieces:2,pictures:0});
const spoken=(id:string,chatId:string):LineSpoken=>({...row(id,chatId),turnId:'',text:['One.','Two.'],piece:0,shown:[]});
const line=(patch:Partial<LineView>={}):LineView=>({speaking:null,paused:null,waiting:[],aside:[],heard:[],held:false,quiet:false,turns:true,rate:1,next:'',...patch});

test('the Room is offered the chats at work and the ones something last happened in, eight in all, each with its state, its app and its voice',()=>{
 const chats=[chat('a',10),chat('b',30),chat('c',99,{archived:true}),chat('d',98,{parentChatId:'a'}),chat('s',97,{sideSourceId:'a'}),chat('e',20),...['f','g','h','i','j','k','l'].map((id,index)=>chat(id,index+1))];
 const turns=[turn('b','running',40),turn('e','waiting',21),turn('a','completed',11),turn('f','needs-model',1)];
 const offered=roomChats(chats,turns,[{name:'Frame Studio',chatIds:['b']}],own=>own.id==='b'?'Ring machine':'Heart');
 assert.deepEqual(offered.map(own=>own.id),['b','e','f','a','l','k','j','i'],'those at work or stopped on him first, then the newest: archived chats, a parallel model\'s own and side chats not yet kept are left out');
 assert.deepEqual(offered[0],{id:'b',title:'Chat b',app:'Frame Studio',voice:'Ring machine',state:'working',models:[],picker:''});
 assert.deepEqual(offered.slice(1,4).map(own=>[own.id,own.app,own.voice,own.state]),[['e','','Heart','needs'],['f','','Heart','needs'],['a','','Heart','quiet']]);
 // Koan 2026-12-28: a chat at work or stopped on him is always there, however many were written to since.
 assert.deepEqual(roomChats(chats,turns,[],()=>'',2).map(own=>own.id),['b','e','f']);
 assert.deepEqual(roomChats(chats,[turn('g','queued',50)],[],()=>'',2).map(own=>own.id),['g','b'],'a message that only waits its turn is no work: its chat is seated by when it was sent, like any other');
 // A reply that ended is something that happened: its chat stands before those written to since it began.
 const ended={...turn('l','completed',2),finished:500} as Turn;
 assert.equal(roomActive(chats.find(own=>own.id==='l')!,[ended]),500);
 assert.deepEqual(roomChats(chats,[...turns,ended],[],()=>'',5).map(own=>own.id),['b','e','f','l','a']);
 // What the list of chats marks unread is news on a quiet card.
 assert.deepEqual(roomChats([chat('a',10,{unread:true}),chat('b',9)],[],[],()=>'').map(own=>own.news),[true,undefined]);
 const withModels=roomChats(chats,turns,[],()=>'',1,own=>({models:[{id:'m',label:'Model of '+own.id,on:true,usable:true}],picker:'Jev'}))[0];
 assert.deepEqual([withModels.models[0].label,withModels.picker],['Model of b','Jev'],'each chat comes with its models and who picks among them');
});

// Koan 2026-12-15, his pick of the mockup's version 7: a box under the chat's name shows the model it answers with,
// and one picked there answers the chat from now on.
test('the model box: a chat\'s models as its message box shows them, and what picking one changes',()=>{
 const label=(model:string)=>model.toUpperCase(),usable=(model:string)=>model!=='gone';
 const models=(own:Partial<Chat>)=>roomModels(own as Chat,label,usable);
 assert.deepEqual(models({pool:['a','b','gone'],selectedModels:['b']}),[{id:'a',label:'A',on:false,usable:true},{id:'b',label:'B',on:true,usable:true},{id:'gone',label:'GONE',on:false,usable:false}]);
 assert.deepEqual(models({pool:['a','b'],selectedModels:['b'],lockedModel:'a'}).map(model=>model.on),[true,true],'the one always used answers as well as those picked');
 assert.deepEqual(models({pool:['deepseek-flash','a'],selected:true}).map(model=>model.on),[true,false],'a chat from before model chips, with DeepSeek ticked');
 assert.deepEqual(models({}),[]);
 // Koan 2026-12-24: with nothing picked, the chat's own model is the one that answers, so it is the one marked.
 assert.deepEqual(models({pool:['a','b'],selectedModels:[],standing:'b'}).map(model=>model.on),[false,true]);
 assert.deepEqual(models({pool:['a','b'],selectedModels:['a'],standing:'b'}).map(model=>model.on),[true,false],'a pick of his comes first');
 assert.deepEqual(models({pool:['a','b'],lockedModel:'a',standing:'b'}).map(model=>model.on),[true,false],'and so does the one always used');
 assert.deepEqual([modelSummary({models:models({pool:['a','b'],standing:'b'}),picker:''}),modelSummary({models:models({pool:['a','b']}),picker:''})],['B','No model'],'no picker: the box names the chat\'s model, or says none can answer');
 // What the box says.
 const said=(own:Partial<Chat>)=>modelSummary({models:models(own),picker:'Jev'});
 assert.deepEqual([said({pool:['a','b'],selectedModels:['b']}),said({pool:['a','b'],selectedModels:['a','b']}),said({pool:['a','b'],selectedModels:[]}),said({pool:['a'],selectedModels:['left-the-chat']})],['B','2 models','Jev picks','Jev picks']);
 // Picking one: it alone is picked. Always use moves with it; a chat without one gets none.
 assert.deepEqual(pickRoomModel({},'b'),{selectedModels:['b'],selected:false});
 assert.deepEqual(pickRoomModel({lockedModel:null},'deepseek-flash'),{selectedModels:['deepseek-flash'],selected:true});
 assert.deepEqual(pickRoomModel({lockedModel:'a'},'b'),{selectedModels:['b'],selected:false,lockedModel:'b'});
 assert.deepEqual(pickRoomModel({lockedModel:'b'},'b'),{selectedModels:['b'],selected:false},'the one always used, picked again, stays as it is');
 // Handing the choice back to the picker: nothing is picked and nothing is always used.
 assert.deepEqual(pickRoomModel({lockedModel:'a'},null),{selectedModels:[],selected:false,lockedModel:null});
 assert.deepEqual(pickRoomModel({},null),{selectedModels:[],selected:false});
});

// Koan 2026-12-28: what waits to be heard stands first. The cards used to keep
// the places they had when the Room opened, and a new chat sat last.
test('a tile says where its chat stands in the line, and the cards are sorted by that',()=>{
 const room:RoomView={chats:['a','b','c'].map(id=>({id,title:'Chat '+id,app:'',voice:'Heart',state:id==='c'?'working' as const:'quiet' as const,models:[],picker:''})),engine:'kokoro',listening:true,onTop:false,places:NO_PLACES,spare:[],removed:[],voices:[]};
 assert.deepEqual(roomTiles(room,line()).map(tile=>[tile.id,tile.stand]),[['c','working'],['a','quiet'],['b','quiet']],'the one at work before the quiet ones, which stay as they were offered');
 // b speaks, a and a chat the Room was not offered (x) wait, c was heard but is working again. entry is what a press
 // reads on; again is what Play again reads from its start.
 const busy=line({speaking:spoken('s1','b'),waiting:[row('w1','x'),{...row('w2','a'),at:700}],heard:[row('h1','c')]});
 const tiles=roomTiles(room,busy);
 assert.deepEqual(tiles.map(tile=>[tile.id,tile.stand,tile.order,tile.entry,tile.again]),[['b','speaking',0,'','s1'],['x','waiting',1,'w1',''],['a','waiting',2,'w2',''],['c','working',0,'','h1']],'the one speaking, the hands up in the line\'s order, then the one at work');
 assert.equal(tiles[1].title,'Chat x');
 assert.deepEqual(tiles.map(tile=>tile.at),[0,0,700,0],'a card knows since when its hand is up, when the line does');
 // b was left half heard for a: a press on b reads on, a press on c (heard) reads nothing, Play again reads either.
 const quiet={...room,chats:room.chats.map(own=>({...own,state:'quiet' as const}))};
 const left=roomTiles(quiet,line({speaking:spoken('w2','a'),aside:[row('s1','b')],heard:[row('h1','c')]}));
 assert.deepEqual(left.map(tile=>[tile.id,tile.stand,tile.entry,tile.again]),[['a','speaking','','w2'],['b','aside','s1','s1'],['c','heard','','h1']]);
 // The line empties: the heard ones say so, and a chat that is neither offered nor in the line leaves.
 const after=roomTiles(quiet,line({heard:[row('s1','b'),row('h1','c')]}));
 assert.deepEqual(after.map(tile=>[tile.id,tile.stand,tile.entry,tile.again]),[['a','quiet','',''],['b','heard','','s1'],['c','heard','','h1']]);
 // Older chats in the line get tiles of their own, and stand where their hands put them.
 const many=line({waiting:['x','y'].map((id,index)=>row('w'+index,id)),aside:[row('s2','z')]});
 assert.deepEqual(roomTiles(room,many).map(tile=>tile.id),['x','y','z','c','a','b']);
 // A chat stopped on him comes before everyone, the one that has waited longest first.
 const ask=(since:number)=>({id:'ap'+since,kind:'command' as const,text:'It asks to run a command.',options:[],since});
 const stopped={...room,chats:[room.chats[0],{...room.chats[1],state:'needs' as const,ask:ask(9)},{...room.chats[2],ask:ask(4)}]};
 assert.deepEqual(roomTiles(stopped,busy).map(tile=>tile.id),['c','b','x','a'],'even before the one speaking');
 // A card he kept or moved holds its seat, and the others are sorted round it.
 const held={...room,places:{...NO_PLACES,held:[{id:'a',seat:2},{id:'b',seat:0},{id:'gone',seat:1}]}};
 assert.deepEqual(roomTiles(held,many).map(tile=>tile.id),['b','x','a','y','z','c']);
 assert.deepEqual(roomTiles({...room,places:{...NO_PLACES,held:[{id:'a',seat:40}]}},line()).map(tile=>tile.id),['c','b','a'],'a seat past the last card is the last one');
 // With no voice set up nothing joins the line, so a quiet chat he has not read stands as having news.
 const unread={...quiet,chats:quiet.chats.map(own=>({...own,news:own.id==='b'}))};
 assert.deepEqual(roomTiles({...unread,engine:''},line()).map(tile=>[tile.id,tile.stand]),[['b','news'],['a','quiet'],['c','quiet']]);
 assert.deepEqual(roomTiles(unread,line()).map(tile=>tile.stand),['quiet','quiet','quiet'],'with a voice its hand goes up in the line instead');
});

test('a card takes a seat and holds it; one that held that seat takes the seat it came from',()=>{
 assert.deepEqual(holdSeat([],'a',3),[{id:'a',seat:3}]);
 assert.deepEqual(holdSeat([{id:'a',seat:3}],'a',1,3),[{id:'a',seat:1}],'moved again, it holds only the new seat');
 assert.deepEqual(holdSeat([{id:'a',seat:3},{id:'b',seat:1}],'a',1,3),[{id:'a',seat:1},{id:'b',seat:3}],'the two change seats');
 assert.deepEqual(holdSeat([{id:'b',seat:1}],'a',1),[{id:'a',seat:1}],'with nowhere to go, the other is sorted again');
 assert.deepEqual(holdSeat([{id:'b',seat:1},{id:'c',seat:4}],'a',1,4),[{id:'c',seat:4},{id:'a',seat:1}],'nor does it take a seat somebody holds');
});

test('a reply\'s pictures are not read aloud; each knows the piece it comes after',()=>{
 const reply='Here is the timeline.\n\n::preview{file="shots/one.png"}\n\nClips snap to the playhead now. And to each other, which took a while to get right because the edges were off by a frame in the old code and nobody had noticed it before.\n\n::preview{file="tris-output:a-saved-output"}\n\n```\n::preview{file="inside-code.png"}\n```\nThat is all.';
 const pieces=spokenPieces(reply);
 assert.ok(pieces.every(piece=>!/preview|png|tris-output/.test(piece)),'a preview line is never spoken');assert.equal(pieces[0],'Here is the timeline.');
 const pictures=spokenPictures(reply);
 assert.deepEqual(pictures.map(picture=>picture.href),['shots/one.png','tris-output:a-saved-output'],'a preview inside a code block is not a picture');
 assert.equal(pictures[0].piece,0);assert.ok(pictures[1].piece>=1&&pictures[1].piece<pieces.length);
 assert.match(pieces[pictures[1].piece],/nobody had noticed it before\./,'the second picture comes with the piece that holds the sentence before it');
 assert.deepEqual(spokenPictures('::preview{file="first.png"}\nThen words.'),[{href:'first.png',piece:0}]);
 assert.deepEqual(spokenPictures('No pictures here.'),[]);
});

// Koan 2026-12-19: the tile menu sets out the Room. A kept chat is always among those seated; a removed one stays out,
// even while a reply of its own waits in the line, until it is used again (Koan 2026-12-24: the latest eight are
// always there).
test('the Room seats kept chats, however stale, and leaves removed ones out',()=>{
 const chats=['a','b','c','d','e','f','g','h','i','j'].map((id,index)=>chat(id,100-index)),turns:Turn[]=[];
 const places=roomPlaces({kept:['h'],out:[{id:'a',at:200},{id:'zz',at:200,for:7},{id:'b'},{at:200}],muted:['b'],seats:['c',7],held:[{id:'c',seat:1},{id:'d',seat:1},{id:'c',seat:2},{id:'e',seat:-1},{seat:3},{id:'f',seat:1.5}]});
 assert.deepEqual(places,{kept:['h'],out:[{id:'a',at:200},{id:'zz',at:200}],muted:['b'],held:[{id:'c',seat:1}]},'only chat ids are kept, each chat and each seat once; the order of seats an older version saved is not read');
 assert.deepEqual(roomPlaces({out:['a','b'],invited:['g']}),NO_PLACES,'chats an older version left out for good are back');
 assert.deepEqual(roomChats(chats,turns,[],()=>'',6,undefined,places).map(own=>own.id),['b','c','d','e','f','h'],'the kept one has a seat, and stands where its last use puts it');
 assert.deepEqual(roomChats(chats,turns,[],()=>'').map(own=>own.id),['a','b','c','d','e','f','g','h'],'with nothing set out, the eight most recent');
 const room:RoomView={chats:roomChats(chats,turns,[],()=>'',6,undefined,places),engine:'kokoro',listening:true,onTop:false,places,spare:[],removed:[],voices:[]};
 const tiles=roomTiles(room,line({waiting:[row('w1','a'),row('w2','g')]}));
 assert.ok(!tiles.some(tile=>tile.id==='a'),'a removed chat is not seated for a reply of its own');
 assert.equal(tiles.find(tile=>tile.id==='g')?.stand,'waiting','a chat with a waiting reply is seated');
 assert.deepEqual(tiles.map(tile=>tile.id),['g','c','b','d','e','f','h'],'the hand up first, and the card that holds seat 2 on it');
});

test('a chat taken out of the Room is back once it is used again, and a swap lasts no longer',()=>{
 const chats=['a','b','c','d','e','f'].map((id,index)=>chat(id,100-index)),shown=(out:RoomPlaces['out'],turns:Turn[]=[])=>roomChats(chats,turns,[],()=>'',3,undefined,{...NO_PLACES,out}).map(own=>own.id);
 const chatOf=(id:string)=>[...chats,chat('old',1,{archived:true})].find(own=>own.id===id);
 assert.deepEqual(stillOut([{id:'a',at:200},{id:'b',at:200}],chatOf,[turn('a','running',201),turn('b','completed',200)]),[{id:'b',at:200}],'a message started in it since: back; none since: still out');
 assert.deepEqual(stillOut([{id:'a',at:200}],chatOf,[{...turn('a','completed',300),contextSnapshot:{turnId:'x',status:'completed'}} as unknown as Turn]),[{id:'a',at:200}],'a copied turn is no use of the chat');
 assert.deepEqual(stillOut([{id:'old',at:200},{id:'gone',at:200},{id:'c',at:200,for:'f'}],chatOf,[]),[{id:'c',at:200,for:'f'}],'a chat archived or deleted meanwhile is forgotten');
 // Removed, then swapped for: the one put in stands where the other would, so newer chats push it out as usual.
 const removed=takeOut([],'a',200);assert.deepEqual(removed,[{id:'a',at:200}]);assert.deepEqual(shown(removed),['b','c','d']);
 const swapped=takeOut([],'b',200,'f');assert.deepEqual(swapped,[{id:'b',at:200,for:'f'}]);assert.deepEqual(shown(swapped),['a','f','c']);
 assert.deepEqual(shown(swapped,[turn('d','completed',300),turn('e','completed',301)]),['e','d','a'],'two newer chats: the one swapped in leaves with the seat it had');
 assert.deepEqual(shown(stillOut(swapped,chatOf,[turn('b','completed',300)]),[turn('b','completed',300)]),['b','a','c'],'the one swapped out is used: it is back, and the other goes');
 // Swapped again, the place is handed on; swapped back, nothing is left of it but the one that stood in.
 const again=takeOut(swapped,'f',210,'e');assert.deepEqual(again,[{id:'f',at:210,for:'e'},{id:'b',at:200,for:'e'}]);assert.deepEqual(shown(again),['a','e','c']);
 assert.deepEqual(shown(takeOut(swapped,'f',210,'b')),['a','b','c']);
 assert.deepEqual(takeOut(swapped,'f',210),[{id:'f',at:210},{id:'b',at:200}],'the one that stood in is removed: both are out');
});

// The same on the saved rows (app/main/voices.ts), with a real store: the check runs before every refresh of the
// windows, so a chat is back the moment a message starts in it, in whichever window that was.
test('a message started in a chat taken out brings it back at once: off the saved list, and its replies are read again',()=>{
 const source=mainSource(),main=(name:string,env:Record<string,unknown>)=>{
  let node:ts.Node|undefined;const visit=(n:ts.Node)=>{if(ts.isFunctionDeclaration(n)&&n.name?.getText(source)===name)node=n;ts.forEachChild(n,visit);};visit(source);assert.ok(node,name);
  return new Function(...Object.keys(env),ts.transpile(node!.getText(source),{target:ts.ScriptTarget.ES2022})+';return '+name)(...Object.values(env));
 };
 const store=new Store(':memory:'),project=store.project(),[a,b,c]=[1,2,3].map(()=>store.update<Chat>('chat',store.chat(project.id).id,{created:1000,updated:1000}));
 let looks=0;const told:string[][]=[],heard:string[]=[],line={mute:(ids:string[])=>told.push(ids),done:(id:string)=>heard.push(id)};
 const voicesRow=main('voicesRow',{store}),roomSettings=main('roomSettings',{voicesRow,roomPlaces}),returns=main('roomReturns',{store,line,voicesRow,roomSettings,stillOut});
 const roomQuiet=()=>{const places=roomSettings();return [...places.muted,...places.out.map((row:{id:string})=>row.id)];};
 const tellQuiet=main('tellQuiet',{store,line,roomReturns:()=>{looks++;return returns();},roomQuiet,quietAt:-1,quietTold:''});
 store.put('settings',{id:'voices',room:{kept:[],out:[{id:a.id,at:2000},{id:b.id,at:2000,for:c.id}],muted:[c.id],seats:[]}});
 tellQuiet();assert.deepEqual(told,[[c.id,a.id,b.id]],'those out are quiet, with the muted');assert.equal(roomSettings().out.length,2);
 tellQuiet();tellQuiet();assert.equal(looks,1,'nothing was written since: nothing is read again');
 store.accept(crypto.randomUUID(),a.id,'Carry on.');tellQuiet();
 assert.deepEqual(roomSettings().out,[{id:b.id,at:2000,for:c.id}],'the chat that was sent a message is off the saved list');assert.deepEqual(told.at(-1),[c.id,b.id],'and is read aloud again');
 assert.deepEqual(heard,[a.id],'a reply of its own that waited unread while it was out counts as heard');
 store.update<Chat>('chat',b.id,{archived:true});tellQuiet();assert.deepEqual(roomSettings().out,[],'an archived chat is forgotten');assert.deepEqual(told.at(-1),[c.id]);
 assert.equal(returns(),false,'with nobody out there is nothing to bring back');
});

test('a picture written into a reply\'s words is one of its pictures',()=>{
 const reply='Here is the poster.\n\n![The poster](tris-output:poster-1)\n\nAnd the logo, ![logo](shots/logo.png "Logo"), as asked.';
 assert.deepEqual(spokenPictures(reply).map(picture=>picture.href),['tris-output:poster-1','shots/logo.png']);
 assert.deepEqual(spokenPictures('```\n![not a picture](x.png)\n```'),[],'a picture inside a code block is not one');
});

test('the stage finds each piece the voice reads in the drawn reply, in order, and lists the reply\'s links',()=>{
 const words='Two things changed The list now keeps its points See github com koan pull 4 for the code The list now keeps its points'.split(' ');
 assert.deepEqual(pieceSpans(words,['Two things changed.','The list now keeps its points.','See github.com for the code.','The list now keeps its points.']),[[0,2],[3,8],[9,17],[18,23]],'a sentence said twice lights where the voice is; a bare address is read by its site');
 assert.deepEqual(pieceSpans(['Hello'],['Not here.','Hello.']),[null,[0,0]]);
 assert.deepEqual(replyLinks('See [the PR](https://github.com/koan/pull/4), and https://electronjs.org/docs. Again https://github.com/koan/pull/4 and http://localhost:3000.'),['https://github.com/koan/pull/4','https://electronjs.org/docs']);
});

test('a working chat says the step it is on, in its chat\'s words, or what its reply waits for (Koan 2026-12-19)',()=>{
 const live=(status:string,extra:Partial<Turn>={})=>({id:'t',chatId:'a',status,created:9,prompt:'',text:'',...extra}) as unknown as Turn;
 const tool=(id:string,status:string,started:number,name='Bash',args:any={description:'Review final compaction code'})=>({id,turnId:'t',name,args,result:null,status,started}) as any;
 const none=()=>[];
 assert.equal(roomDoing([live('completed')],none,[]),'','a chat writing nothing says nothing');
 assert.equal(roomDoing([live('running')],none,[]),'Waiting for model');
 assert.equal(roomDoing([live('dispatching')],none,[]),'Preparing reply');
 assert.equal(roomDoing([live('running',{activity:'Compressing context'})],none,[]),'Compressing context');
 assert.equal(roomDoing([live('waiting')],none,[{turnId:'t',status:'pending',method:'approval'}]),'Waiting for approval');
 const steps=[tool('1','completed',1,'Read',{file_path:'app/room.ts'}),tool('2','running',2),tool('3','completed',3,'TodoWrite',{})];
 assert.equal(roomDoing([live('running')],id=>id==='t'?steps:[],[]),'Review final compaction code','the step running, in the words the chat shows');
 assert.equal(roomDoing([live('running')],()=>[tool('1','completed',1,'Read',{file_path:'app/room.ts'})],[]),'Read room.ts','between steps, the last one');
});

// Koan 2026-12-28: a card stalled on a model it waited for. The card read the chat's newest turn at work, so a
// message he sent while the reply ran, or the turn of one of its agents, took the card over: it said "Waiting for
// model" or the agent's step, lost its update line and counted from nought.
test('a working card reads the chat\'s own reply, not a message that waits behind it nor an agent\'s turn',()=>{
 const own=(id:string,created:number,extra:Partial<Turn>={})=>({id,chatId:'a',status:'running',created,prompt:'',text:'',...extra}) as unknown as Turn;
 const say=(text:string)=>spokenPieces(text).join(' '),tool=(turnId:string,description:string)=>({id:turnId+'-tool',turnId,name:'Bash',args:{description},result:null,status:'running',started:1}) as any;
 const steps=(id:string)=>id==='reply'?[tool('reply','Run the unit tests')]:id==='agent'?[tool('agent','Open the site')]:[];
 const reply=own('reply',10,{text:'Reading the Room\'s code.',activity:'Running tools'});
 const sent=own('sent',20,{delivery:'sent',activity:'Sent, it reads it after the current step'}),read=own('read',30,{answeredIn:'reply'});
 const agent=own('agent',40,{automatic:{originTurnId:'reply',taskId:'task',kind:'agent'},text:'Visiting the site.',activity:'Waiting for model'});
 for(const turns of [[reply],[reply,sent],[reply,read],[reply,sent,read,agent]]){
  assert.equal(roomDoing(turns,steps,[]),'Run the unit tests');assert.equal(roomSaid(turns,say)?.text,'Reading the Room\'s code.');
  assert.equal(roomSince(turns),10);assert.equal(roomWriting(turns),'reply');
 }
 // Nothing of its own at work: an agent's turn that the chat is answering is what it writes.
 assert.equal(roomWriting([{...reply,status:'completed'} as Turn,agent]),'agent');assert.equal(roomDoing([{...reply,status:'completed'} as Turn,agent],steps,[]),'Open the site');
 assert.equal(roomWriting([{...reply,status:'completed'} as Turn]),'');
});

test('a working chat\'s newest update line, as the voice would say it (Koan 2026-12-20)',()=>{
 const live=(status:string,extra:Partial<Turn>={})=>({id:'t',chatId:'a',status,created:9,prompt:'',text:'',...extra}) as unknown as Turn;
 const say=(text:string)=>spokenPieces(text).join(' ');
 assert.equal(roomSaid([live('completed',{text:'All done.'})],say),undefined,'a finished reply has no update line');
 assert.equal(roomSaid([live('running')],say),undefined,'nothing written yet');
 assert.deepEqual(roomSaid([live('running',{text:'Looking at the sidebar first.\n\n**Adding** the nine themes now.'})],say),{text:'Adding the nine themes now.',turnId:'t'},'the last paragraph, without its markup');
 assert.deepEqual(roomSaid([live('running',{interimText:'Checking the build.',text:''})],say),{text:'Checking the build.',turnId:'t'});
 assert.ok(roomSaid([live('running',{text:'word '.repeat(80)})],say)!.text.endsWith('…'),'a long line is cut');
});

// Koan 2026-12-22, his pick: version 2 of the Room mockup. A chat stopped on him shows what it asks on its card, with
// the answers its chat offers.
test('a card asks what its chat is stopped on, with the chat\'s own answers',()=>{
 const ask=(method:string,params:any)=>roomAsk({id:'ap',method,params});
 // A command: its words, the command, where it runs. Always is not offered on a card.
 assert.deepEqual(ask('approval',{command:'npm run release',description:'Build the installer',directory:'C:/work/app'}),{id:'ap',kind:'command',text:'Build the installer',command:'npm run release',directory:'C:/work/app',options:[{label:'Allow once',value:'once'},{label:'Deny',value:'deny'}]});
 assert.deepEqual(ask('approval',{command:'git push',description:'git push'}),{id:'ap',kind:'command',text:'It asks to run a command.',command:'git push',directory:undefined,options:[{label:'Allow once',value:'once'},{label:'Deny',value:'deny'}]},'a description that is only the command is not said twice');
 assert.equal(ask('approval',{description:'Delete the old build folder'}).command,undefined);
 // A plan, a project's settings, an app on this PC.
 const plan=ask('approval',{plan:'1. Move the file.\n2. Run the tests.',description:'Plan'});
 assert.deepEqual([plan.kind,plan.plan,plan.options.map(option=>option.label)],['plan','1. Move the file.\n2. Run the tests.',['Approve plan','Keep planning']]);
 assert.deepEqual(ask('project-trust',{directory:'C:/work/app'}).options.map(option=>option.label),['Trust and continue','Continue without project settings']);
 assert.deepEqual(ask('project-trust',{sourceDiscovery:true}).options.map(option=>option.label),['Trust and continue','Skip this operation']);
 const screen=ask('approval',{screenApp:'Notepad',description:'Use Notepad'});
 assert.deepEqual([screen.kind,screen.text,screen.options.map(option=>[option.label,option.value])],['screen','Use Notepad',[['Allow for this chat','once'],['No','deny']]]);
 // A question: one question with a few choices, one to pick, gets a button for each; anything else is answered in the chat.
 const one=ask('clarify',{question:'Which side should the cards sit on?',choices:['Right (Recommended)','Left']});
 assert.deepEqual(one,{id:'ap',kind:'question',text:'Which side should the cards sit on?',options:[{label:'Right',value:'Right (Recommended)'},{label:'Left',value:'Left'}]},'the answer sent is the choice as the chat wrote it');
 assert.deepEqual(ask('clarify',{question:'What should it be called?'}).options,[],'a question to be written');
 assert.deepEqual(ask('clarify',{question:'Which of these?',choices:['A','B'],multi_select:true}).options,[],'several may be picked');
 assert.deepEqual(ask('clarify',{questions:[{qid:'1',question:'First?',choices:['A','B']},{qid:'2',question:'Second?',choices:['C','D']}]}).options,[],'several questions');
 assert.deepEqual(ask('clarify',{question:'Which?',choices:['A','B','C','D','E']}).options,[],'more choices than a card holds');
 // What the voice says for each.
 assert.equal(askWords(one),'Which side should the cards sit on?');
 assert.equal(askWords(plan),'My plan is ready for you to review.');
 assert.equal(askWords(ask('project-trust',{})),'This project has settings for you to review.');
 assert.equal(askWords(ask('approval',{command:'npm run release',description:'Build the installer'})),'I need your approval. Build the installer');
 assert.equal(askWords(ask('approval',{command:'git push'})),'I need your approval. I want to run a command.','a command is not read out');
 assert.equal(askWords(ask('approval',{screenApp:'Notepad'})),'I need your approval. I want to use an app on this PC.');
});

test('what a card shows of its chat: its last reply, what he last said to it, and since when it works',()=>{
 const own=(id:string,status:string,created:number,extra:Record<string,unknown>={})=>({id,chatId:'a',status,created,prompt:'',text:'',...extra}) as unknown as Turn;
 const spoken=(text:string)=>!!text.trim();
 const turns=[own('t1','completed',1,{prompt:'Make the cards bigger.',text:'Done, they are bigger.'}),own('t2','completed',2,{prompt:'ignored',text:'A check ran.',automatic:{originTurnId:'t1',taskId:'task'}}),own('t3','running',3,{prompt:'  And  the\nfooter? ',text:'Looking.'})];
 assert.deepEqual(roomLast(turns,spoken),{turnId:'t1',text:'Done, they are bigger.'},'a reply still being written is not the last reply, nor is an automatic one');
 assert.deepEqual(roomLast([own('t','failed',1,{text:'Half.'})],spoken),{turnId:'',text:''});
 assert.deepEqual(roomLast([own('t','partial',1,{text:'Half.'})],spoken),{turnId:'t',text:'Half.'});
 // A parallel group: its answers together, those that have words.
 const group=[own('g','completed',5,{jobs:['j1','j2','j3']}),own('j1','completed',5,{parentTurnId:'g',text:'First answer.'}),own('j2','failed',5,{parentTurnId:'g',text:'Broken.'}),own('j3','completed',5,{parentTurnId:'g',text:'Third answer.'})];
 assert.deepEqual(roomLast(group,spoken),{turnId:'g',text:'First answer.\n\nThird answer.'});
 assert.deepEqual(roomAsked(turns),{text:'And the footer?',at:3},'his newest words, on one line');
 assert.equal(roomAsked([own('t','completed',1)]),undefined);
 assert.ok(roomAsked([own('t','completed',1,{prompt:'word '.repeat(80)})])!.text.endsWith('…'));
 assert.equal(roomSince(turns),3);assert.equal(roomSince(turns.slice(0,2)),0,'a chat writing nothing');
});

// Koan 2027-01-02: every web address in the Room is a live link.
test('plain words are cut where their web links are: bare addresses, and a reply\'s links by the words its card shows',async()=>{
 const {linkParts}=await import('../app/room'),{spokenLinks,spokenText}=await import('../app/spoken-text');
 assert.deepEqual(linkParts('Compare our page with https://example.org/openings and tell me. Is it https://example.com?'),
  ['Compare our page with ',{text:'https://example.org/openings',url:'https://example.org/openings'},' and tell me. Is it ',{text:'https://example.com',url:'https://example.com'},'?']);
 assert.deepEqual(linkParts('No address here.'),['No address here.']);
 assert.deepEqual(linkParts('Cut short at https://example.org/a-very-lo…'),['Cut short at https://example.org/a-very-lo…'],'an address the words cut short is left as words');
 const reply='Two shops list prices: https://www.example.net/prints at 38 and https://example.com/shop/a2. See [the **notes**](https://example.org/notes "Notes") too.\n\n```\nhttps://example.org/in-code\n```\n![a picture](https://example.org/p.png)';
 const links=spokenLinks(reply);
 assert.deepEqual(links,[{text:'example.net',url:'https://www.example.net/prints'},{text:'example.com',url:'https://example.com/shop/a2'},{text:'the notes',url:'https://example.org/notes'}],'as the spoken text words them; code and pictures hold no links');
 const head=spokenText(reply).replace(/\s+/g,' ');
 assert.deepEqual(linkParts(head,links).filter(part=>typeof part!=='string'),links,'each is found in the spoken words: '+head);
 assert.deepEqual(linkParts('Not example.network, but example.net. Then example.net again.',[links[0]]),['Not example.network, but ',links[0],'. Then example.net again.'],'whole words only, each link once');
 assert.deepEqual(linkParts('The notes were cut…',[links[0],links[2]]),['The notes were cut…'],'a link whose words are not there is left out');
 assert.deepEqual(spokenLinks('[mail](mailto:a@example.org) and [local](page.html)'),[]);
});

// Koan 2027-01-02: what a reply has for him to look at is a stack, and one he approved leaves it.
test('a reply\'s stack holds each of its pictures and pages once, in order, less those he approved',async()=>{
 const {lookKey,roomLooks}=await import('../app/room');
 assert.deepEqual(roomLooks('turn-1',['a.png','page.html','a.png','b.png']),['a.png','page.html','b.png']);
 assert.deepEqual(roomLooks('turn-1',['a.png','page.html','b.png'],[lookKey('turn-1','page.html'),lookKey('turn-2','a.png')]),['a.png','b.png'],'approved in another reply is not approved in this one');
 assert.deepEqual(roomLooks('turn-1',['a.png'],[lookKey('turn-1','a.png')]),[],'an empty stack is no stack');
 assert.deepEqual(roomLooks(undefined,['a.png']),[],'a reply that is not a message of a chat shows none');
 assert.deepEqual(roomLooks('',['a.png']),[]);
});
