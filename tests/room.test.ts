import test from 'node:test';
import assert from 'node:assert/strict';
import {modelSummary,NO_PLACES,pickRoomModel,roomChats,roomDoing,roomModels,roomPlaces,roomSaid,roomTiles,type RoomView} from '../app/room';
import {pieceSpans,replyLinks} from '../app/room-words';
import {spokenPictures,spokenPieces} from '../app/spoken-text';
import type {Chat,Turn} from '../app/types';
import type {LineRow,LineSpoken,LineView} from '../app/voice-line';

// Koan 2026-12-12: the Room, one window for every chat's voice.
const chat=(id:string,updated:number,extra:Partial<Chat>={})=>({id,title:'Chat '+id,projectId:'p',created:1,updated,...extra}) as Chat;
const turn=(chatId:string,status:string,created=5)=>({id:chatId+'-'+status,chatId,status,created,prompt:'',text:''}) as unknown as Turn;
const row=(id:string,chatId:string):LineRow=>({id,chatId,title:'Chat '+chatId,app:'',pieces:2,pictures:0});
const spoken=(id:string,chatId:string):LineSpoken=>({...row(id,chatId),turnId:'',text:['One.','Two.'],piece:0,shown:[]});
const line=(patch:Partial<LineView>={}):LineView=>({speaking:null,paused:null,waiting:[],aside:[],heard:[],held:false,quiet:false,turns:true,rate:1,...patch});

test('the Room is offered the six most recently used chats, each with its state, its app and its voice',()=>{
 const chats=[chat('a',10),chat('b',30),chat('c',99,{archived:true}),chat('d',98,{parentChatId:'a'}),chat('e',20),...['f','g','h','i'].map((id,index)=>chat(id,index+1))];
 const turns=[turn('b','running',40),turn('e','waiting',21),turn('a','completed',11),turn('f','needs-model',1)];
 const offered=roomChats(chats,turns,[{name:'Frame Studio',chatIds:['b']}],own=>own.id==='b'?'Ring machine':'Heart');
 assert.deepEqual(offered.map(own=>own.id),['b','e','a','i','h','g'],'newest first; archived chats and side chats are left out');
 assert.deepEqual(offered[0],{id:'b',title:'Chat b',app:'Frame Studio',voice:'Ring machine',state:'working',models:[],picker:''});
 assert.deepEqual(offered.slice(1,3).map(own=>[own.id,own.app,own.voice,own.state]),[['e','','Heart','needs'],['a','','Heart','quiet']]);
 assert.equal(roomChats(chats,turns,[],()=>'',2).length,2);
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

test('a tile says where its chat stands in the line, and keeps its place while the Room is open',()=>{
 const room:RoomView={chats:['a','b','c'].map(id=>({id,title:'Chat '+id,app:'',voice:'Heart',state:id==='c'?'working' as const:'quiet' as const,models:[],picker:''})),engine:'kokoro',listening:true,onTop:false,places:NO_PLACES,spare:[],removed:[],voices:[]};
 const first=roomTiles(room,line(),[]);
 assert.deepEqual(first.map(tile=>[tile.id,tile.stand]),[['a','quiet'],['b','quiet'],['c','working']]);
 // b speaks, a and a chat the Room was not offered (x) wait, c was heard but is working again. entry is what a press
 // reads on; again is what Play again reads from its start.
 const busy=line({speaking:spoken('s1','b'),waiting:[row('w1','x'),row('w2','a')],heard:[row('h1','c')]});
 const tiles=roomTiles(room,busy,first.map(tile=>tile.id));
 assert.deepEqual(tiles.map(tile=>[tile.id,tile.stand,tile.order,tile.entry,tile.again]),[['a','waiting',2,'w2',''],['b','speaking',0,'','s1'],['c','working',0,'','h1'],['x','waiting',1,'w1','']],'known chats keep their seats; a newcomer sits after them');
 assert.equal(tiles[3].title,'Chat x');
 // b was left half heard for a: a press on b reads on, a press on c (heard) reads nothing, Play again reads either.
 const left=roomTiles({...room,chats:room.chats.map(own=>({...own,state:'quiet' as const}))},line({speaking:spoken('w2','a'),aside:[row('s1','b')],heard:[row('h1','c')]}),tiles.map(tile=>tile.id));
 assert.deepEqual(left.map(tile=>[tile.id,tile.stand,tile.entry,tile.again]),[['a','speaking','','w2'],['b','aside','s1','s1'],['c','heard','','h1']]);
 // The line empties: the heard ones say so, and nobody moves.
 const after=roomTiles({...room,chats:room.chats.map(own=>({...own,state:'quiet' as const}))},line({heard:[row('s1','b'),row('h1','c')]}),tiles.map(tile=>tile.id));
 assert.deepEqual(after.map(tile=>[tile.id,tile.stand,tile.entry,tile.again]),[['a','quiet','',''],['b','heard','','s1'],['c','heard','','h1']],'a chat that is neither offered nor in the line leaves');
 // More chats in the line than tiles: every one of them is shown.
 const many=line({waiting:['a','b','c','x','y'].map((id,index)=>row('w'+index,id))});
 assert.deepEqual(roomTiles(room,many,[],3).map(tile=>tile.id),['a','b','c','x','y']);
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

// Koan 2026-12-19: the tile menu sets out the Room. Kept and brought-in chats are seated first; a removed one stays
// out, even while a reply of its own waits in the line.
test('the Room seats kept and brought-in chats first and leaves removed ones out',()=>{
 const chats=['a','b','c','d','e','f','g','h'].map((id,index)=>chat(id,100-index)),turns:Turn[]=[];
 const places=roomPlaces({kept:['h'],invited:['g'],out:['a','zz'],muted:['b'],seats:['c',7]});
 assert.deepEqual(places,{kept:['h'],out:['a','zz'],invited:['g'],muted:['b'],seats:['c']},'only chat ids are kept');
 assert.deepEqual(roomChats(chats,turns,[],()=>'',6,undefined,places).map(own=>own.id),['h','g','b','c','d','e']);
 assert.deepEqual(roomChats(chats,turns,[],()=>'').map(own=>own.id),['a','b','c','d','e','f'],'with nothing set out, the six most recent');
 const room:RoomView={chats:roomChats(chats,turns,[],()=>'',6,undefined,places),engine:'kokoro',listening:true,onTop:false,places,spare:[],removed:[],voices:[]};
 const tiles=roomTiles(room,line({waiting:[row('w1','a'),row('w2','f')]}),[]);
 assert.ok(!tiles.some(tile=>tile.id==='a'),'a removed chat is not seated for a reply of its own');
 assert.equal(tiles.find(tile=>tile.id==='f')?.stand,'waiting','a chat with a waiting reply is seated');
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

test('a working chat\'s newest update line, as the voice would say it (Koan 2026-12-20)',()=>{
 const live=(status:string,extra:Partial<Turn>={})=>({id:'t',chatId:'a',status,created:9,prompt:'',text:'',...extra}) as unknown as Turn;
 const say=(text:string)=>spokenPieces(text).join(' ');
 assert.equal(roomSaid([live('completed',{text:'All done.'})],say),undefined,'a finished reply has no update line');
 assert.equal(roomSaid([live('running')],say),undefined,'nothing written yet');
 assert.deepEqual(roomSaid([live('running',{text:'Looking at the sidebar first.\n\n**Adding** the nine themes now.'})],say),{text:'Adding the nine themes now.',turnId:'t'},'the last paragraph, without its markup');
 assert.deepEqual(roomSaid([live('running',{interimText:'Checking the build.',text:''})],say),{text:'Checking the build.',turnId:'t'});
 assert.ok(roomSaid([live('running',{text:'word '.repeat(80)})],say)!.text.endsWith('…'),'a long line is cut');
});
