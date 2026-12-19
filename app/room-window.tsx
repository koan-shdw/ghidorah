// The Room's window (Koan 2026-12-12; his pick: version 6 of the mockup, with Lift, the Talk button in the Send arrow's
// colour). Every chat's voice in one place: the chat that has the floor is large and its reply lights up piece by
// piece; the others are tiles, numbered in the order they will be read. Hold Talk (or Space) and what is said goes to
// the chat picked, shown where its reply was. A reply's pictures wait under its words: one under the pointer lifts, a
// click shows it large, and its own microphone sends what is said about that picture. The line itself is main's
// (voice-line.ts); this window shows it and steers it.
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useDictation} from './dictation';
import {Button,Icon,Menu,Switch,type ButtonWord,type MenuHead,type MenuItem} from './kit';
import {watchLook} from './look';
import {bands} from './menu-grammar';
import {modelSummary,roomTiles,type RoomTile,type RoomView} from './room';
import type {SavedApp} from './saved-apps';
import {speaker} from './speaker';
import {RATES,type LinePicture,type LineSpoken} from './voice-line';
import {replyLinks,RoomWords} from './room-words';
import {LineTile,LineWave,useLine} from './voice-line-ui';
import './room.css';

const api=window.desktop;
type Apps=Pick<SavedApp,'name'|'icon'|'chatIds'>[];
type Shown={url:string;name:string;kind:'image'|'html'};
type Talk={chatId:string;picture:{name:string;number:number;url:string}|null};
// A chat's last reply as main reads it from the chat (roomReply).
// text: the reply as written, drawn as its chat draws it.
type Last={chatId:string;turnId:string;pieces:string[];pictures:LinePicture[];text:string};
// The tile menu (Koan 2026-12-19, his pick: V3 of the mockup): where it opens, for which chat, and that chat's last
// reply (for Copy and its links) once main has read it.
type TileMenu={x:number;y:number;chatId:string;reply:{text:string;links:string[]}|null};
const failure=(error:unknown)=>String(error).replace(/^Error: /,'').replace(/^Error invoking remote method 'app': (?:Error: )?/,'');
const call=(method:string,args?:any)=>api.invoke(method,args);
const STAND:Record<RoomTile['stand'],string>={speaking:'Speaking',waiting:'Waiting',aside:'Half heard',heard:'Heard',working:'Working',needs:'Needs you',quiet:'Quiet'};
const IDLE:Record<RoomTile['stand'],string>={speaking:'Its reply is being read.',waiting:'Its reply is waiting. Press it to hear it now.',aside:'You left its reply part-way through. Press it to carry on from there.',heard:'You have heard its last reply.',working:'Writing its reply. It joins the line when it is done.',needs:'It is waiting for you. Answer in its chat, or hold Talk and say it.',quiet:'Nothing new from this chat.'};
const HOLD_WORDS:ButtonWord[]=[{label:'Hold the line',icon:'pause'},{label:'Carry on',icon:'play'}];
const PLAY_WORDS:ButtonWord[]=[{label:'Skip',icon:'skip'},{label:'Play again',icon:'restart'},{label:'Play',icon:'play'}];
const PRESS:Record<RoomTile['stand'],string>={speaking:'Speaking now',waiting:'Hear it now',aside:'Carry on from where you left it',heard:'Pick it to talk to it',working:'Pick it to talk to it',needs:'Pick it to talk to it',quiet:'Pick it to talk to it'};

export function RoomWindow(){
 const line=useLine();
 const [room,setRoom]=useState<RoomView|null>(null),[apps,setApps]=useState<Apps>([]),[note,setNote]=useState(''),[error,setError]=useState('');
 const [target,setTarget]=useState(''),[talk,setTalk]=useState<Talk|null>(null),[words,setWords]=useState(''),[large,setLarge]=useState<string|null>(null);
 const [shown,setShown]=useState<Record<string,Shown|null>>({}),[last,setLast]=useState<Last|null>(null);
 // models: where the model box's list is open (under the box). shutAt: when it last closed, so the press that closes
 // it does not open it again.
 const [models,setModels]=useState<{x:number;y:number}|null>(null),shutAt=useRef(0),shutModels=useRef(()=>{shutAt.current=performance.now();setModels(null);}).current;
 // menu: the tile menu; links: the stage's list of links, open under its button.
 const [menu,setMenu]=useState<TileMenu|null>(null),[links,setLinks]=useState<{x:number;y:number}|null>(null),[moved,setMoved]=useState(0);
 const seats=useRef<string[]>([]),spoken=useRef(''),box=useRef<HTMLTextAreaElement>(null),asked=useRef(new Set<string>());
 // The reply's words scroll: they follow the piece being read until the owner scrolls away himself (hand: when he
 // last moved them; own: he has scrolled the piece being read out of sight).
 // lit: where the piece being read is drawn, in a reply drawn as its chat draws it (room-words.tsx).
 const read=useRef<HTMLDivElement>(null),hand=useRef(0),own=useRef(false),lit=useRef<Range|null>(null);
 const fail=(problem:unknown)=>setError(failure(problem));
 spoken.current=words;

 useEffect(()=>{
  const look=watchLook();document.title='Room';
  // A reply whose own window has gone is read here, so this window listens for the floor too.
  const quiet=speaker.onHush(()=>{});
  void call('roomState').then(state=>{setRoom(state.room);setApps(state.apps||[]);}).catch(fail);
  const stop=api.subscribe(next=>{if(next.room)setRoom(next.room);if(next.roomApps)setApps(next.roomApps);});
  return()=>{look();stop();quiet();speaker.stop();};
 },[]);
 useEffect(()=>{if(!note)return;const timer=setTimeout(()=>setNote(''),3600);return()=>clearTimeout(timer);},[note]);

 // The seats start as Move to seat last left them; while the window is open they are held as they are.
 if(room&&!seats.current.length)seats.current=room.places?.seats||[];
 const tiles=useMemo(()=>room?roomTiles(room,line,seats.current):[],[room,line,moved]);
 seats.current=tiles.map(tile=>tile.id);
 // onFloor: the reply the line is reading, or holding part-way while the line is held or a window records.
 const onFloor:LineSpoken|null=line.speaking||line.paused,floorTile=tiles.find(tile=>tile.id===onFloor?.chatId);
 // The chat the Talk button talks to: the one pressed last, else the one speaking, else the first tile.
 const picked=tiles.find(tile=>tile.id===target)||floorTile||tiles[0];
 // Whoever takes the floor becomes the chat picked, as in a call, until the owner picks a chat that has nothing to
 // read (to talk to it): then that chat stays picked while the line goes on beside it.
 const following=useRef(true);
 useEffect(()=>{if(line.speaking?.chatId&&!talk&&following.current)setTarget(line.speaking.chatId);},[line.speaking?.id]);
 // The stage shows the chat picked, with its reply while that is the one on the floor.
 const reading:LineSpoken|null=onFloor&&(following.current||!onFloor.chatId||onFloor.chatId===picked?.id)?onFloor:null,readingTile=tiles.find(tile=>tile.id===reading?.chatId);
 const subject=talk?tiles.find(tile=>tile.id===talk.chatId):reading?readingTile:picked;
 const name=(tile?:RoomTile)=>tile?tile.app||tile.title:reading?.app||reading?.title||'';

 // The chat's last reply stays on the stage, greyed, while nothing of it is being read (Koan 2026-12-13). Main reads
 // it from the chat, again whenever the chat's standing changes, so a reply the Room never read is there too.
 useEffect(()=>{
  const chatId=subject?.id||'';if(!chatId){setLast(null);return;}
  let current=true;
  void call('roomReply',{chatId}).then((value:Omit<Last,'chatId'>)=>{if(current)setLast({chatId,...value});},()=>{if(current)setLast(null);});
  return()=>{current=false;};
 },[subject?.id,subject?.stand,subject?.entry,subject?.again]);
 // A working chat's newest update line (Koan 2026-12-20): shown on the stage, and said by the chat on the stage when
 // nothing else is being read and Read updates aloud is on (main checks the rest, and says each line once).
 const update=!talk&&subject?.state==='working'?subject.said:undefined,updateKey=update?subject!.id+' '+update.text:'';
 useEffect(()=>{if(!updateKey||room?.updates===false||line.speaking||line.paused||line.waiting.length)return;void call('roomSay',{chatId:subject!.id,turnId:update!.turnId}).catch(()=>{});},[updateKey]);
 const kept:LineSpoken|null=!reading&&!talk&&subject&&last?.chatId===subject.id&&last.pieces.length?{id:'kept '+last.turnId,chatId:subject.id,title:subject.title,app:subject.app,pieces:last.pieces.length,pictures:last.pictures.length,turnId:last.turnId,text:last.pieces,piece:-1,shown:last.pictures}:null;
 // staged: the reply whose words are on the stage, being read or kept.
 const staged=reading||kept;
 // markdown: the staged reply as written, when main has read it from the chat and the voice reads the very same
 // pieces of it (else its pieces are shown as they are read); stageLinks: its web links.
 const markdown=staged&&last&&last.chatId===staged.chatId&&last.turnId===staged.turnId&&last.pieces.length===staged.text.length&&last.pieces.every((piece,index)=>piece===staged.text[index])?last.text||'':'',stageLinks=markdown?replyLinks(markdown):[];

 // The pictures of the reply on the stage: each is asked for once, by the message it belongs to.
 const pictures:LinePicture[]=staged?.shown||[];
 useEffect(()=>{
  if(!staged?.turnId)return;
  for(const picture of pictures){
   const key=staged.turnId+' '+picture.href;if(asked.current.has(key))continue;asked.current.add(key);
   void call('roomPicture',{turnId:staged.turnId,href:picture.href}).then((value:Shown)=>setShown(held=>({...held,[key]:value})),()=>setShown(held=>({...held,[key]:null})));
  }
 },[staged?.id,pictures.length]);
 const picture=(index:number)=>staged?shown[staged.turnId+' '+pictures[index]?.href]:undefined;
 useEffect(()=>{setLarge(null);},[staged?.id]);
 // A new reply starts at its top and is followed again.
 useEffect(()=>{own.current=false;if(read.current)read.current.scrollTop=0;},[staged?.id]);
 const litBox=()=>markdown?lit.current?.getBoundingClientRect():read.current?.querySelector('span.on')?.getBoundingClientRect();
 const inSight=()=>{const words=read.current,b=litBox();if(!words||!b)return true;const a=words.getBoundingClientRect();return b.bottom>a.top&&b.top<a.bottom;};
 useEffect(()=>{
  const words=read.current,b=litBox();if(!words||!b||own.current)return;
  const a=words.getBoundingClientRect();
  if(b.top<a.top||b.bottom>a.bottom)words.scrollTop=Math.max(0,words.scrollTop+b.top-a.top-words.clientHeight/4);
 },[reading?.id,reading?.piece]);
 const touched=()=>{hand.current=performance.now();};
 const scrolled=()=>{if(performance.now()-hand.current<1500)own.current=!inSight();};

 // Talking: the dictation the message box uses, pointed at the chat picked. Letting go finishes, waits for the last
 // words and sends them as a typed message would go.
 const dictation=useDictation({chatId:talk?.chatId||picked?.id||'',draft:words,change:setWords,input:box});
 useEffect(()=>{if(talk)void dictation.start();},[talk]);
 const began=useRef(false);
 useEffect(()=>{if(dictation.phase!=='idle')began.current=true;else if(began.current){began.current=false;setTalk(null);}},[dictation.phase]);
 function talkStart(chatId:string,about:Talk['picture']=null){
  if(talk||!chatId)return;
  if(!room?.listening){setError('Set up listening in Settings › Voice to talk to a chat.');return;}
  setError('');setNote('');setWords('');setLarge(null);setTarget(chatId);setTalk({chatId,picture:about});
 }
 function send(to:Talk){
  const text=spoken.current.trim(),tile=tiles.find(row=>row.id===to.chatId);setTalk(null);setWords('');following.current=true;
  if(!text){setNote('Nothing was heard, so nothing was sent.');return;}
  void call('roomSend',{id:crypto.randomUUID(),chatId:to.chatId,text:(to.picture?'About the picture '+to.picture.name+' in your reply: ':'')+text})
   .then(()=>setNote('Sent to '+name(tile)+(to.picture?', about picture '+to.picture.number:'')+'. Its reply joins the line.'),fail);
 }
 function talkEnd(){const to=talk;if(!to)return;if(!dictation.finishThen(()=>send(to))){setTalk(null);setWords('');}}
 function talkCancel(){if(!talk)return;dictation.cancel();setTalk(null);setWords('');following.current=true;setNote('Cancelled. Nothing was sent.');}
 // Pressing a chat turns to it (Koan 2026-12-12). One with something to read takes the floor: a waiting reply from
 // its start, one left half heard from where it was left. Any other chat just stops whoever is speaking, who is set
 // aside half heard. A reply already heard is not read again by a press: Play again does that.
 function press(tile:RoomTile){
  if(talk)return;setError('');setTarget(tile.id);
  const reads=tile.stand==='speaking'||!!tile.entry;following.current=reads;
  if(tile.stand==='speaking')return;
  if(tile.entry)void call('linePlay',{id:tile.entry}).catch(fail);
  else if(line.speaking)void call('lineAway').catch(fail);
 }
 // The model box (Koan 2026-12-15, his pick of the mockup's version 7): the model the chat on the stage answers with.
 // Picking one changes the chat itself, as its chip alone picked in its message box would, so what is said here goes
 // to that model; the first row hands the choice back to the picker.
 useEffect(()=>{setModels(null);},[subject?.id,!!talk]);
 function pickModel(tile:RoomTile,model:string|null,label:string){
  shutModels();setError('');
  void call('roomModel',{chatId:tile.id,model}).then(()=>setNote(model?name(tile)+' now answers with '+label+'. What you say here goes to it.':label+' for '+name(tile)+' from now on.'),fail);
 }
 // A chat's models as a menu: the stage's model box and the tile menu's Model alike.
 const modelRows=(tile:RoomTile):MenuItem[]=>[
  {label:tile.picker+' picks',icon:'models',checked:!tile.models.some(model=>model.on),action:()=>pickModel(tile,null,tile.picker+' picks')},
  ...tile.models.map((model,index):MenuItem=>({label:model.label,icon:'models',checked:model.on,separator:index===0,disabled:!model.usable,title:model.usable?undefined:'Not connected, or held by a limit',action:()=>pickModel(tile,model.id,model.label)})),
 ];
 const modelItems:MenuItem[]=subject&&models?modelRows(subject):[];
 // Skip a chat's reply (Koan 2026-12-13): speaking, paused or left half heard, it is over and counts as heard.
 function skipReply(tile:RoomTile){if(talk)return;setError('');following.current=true;void call('lineDone',{chatId:tile.id}).catch(fail);}
 // Play (Koan 2026-12-19: a reply skipped, or one the Room never read, could not be heard again): a waiting reply
 // takes the floor, one left half heard reads on, one heard is read again from its start, and one the line no longer
 // holds (or never had) is read from the chat. It is always the chat's last reply, the one on the stage (Koan
 // 2026-12-19: Play again after Skip read the older reply the line remembered); main finds it (roomPlay).
 function play(tile:RoomTile){
  if(talk)return;setError('');setTarget(tile.id);following.current=true;
  void call('roomPlay',{chatId:tile.id}).catch(fail);
 }
 const playWord=(tile?:RoomTile)=>tile?.entry?'Play':tile?.again?'Play again':'Play';
 const browse=(chatId:string,url:string)=>void call('roomBrowse',{chatId,url}).catch(fail);

 // The tile menu (Koan 2026-12-19, his pick: V3 of the mockup, in the menu grammar of menu-grammar.ts): on any tile
 // or the big chat. Its last reply is read when it opens, for Copy and its links.
 const shutMenu=useRef(()=>setMenu(null)).current;
 function openMenu(tile:RoomTile,x:number,y:number){
  if(talk)return;setError('');setModels(null);setLinks(null);setMenu({x,y,chatId:tile.id,reply:null});
  void call('roomReply',{chatId:tile.id}).then((value:Omit<Last,'chatId'>)=>setMenu(open=>open?.chatId===tile.id?{...open,reply:{text:value.text||'',links:replyLinks(value.text||'')}}:open)).catch(()=>{});
 }
 function arrange(args:Record<string,unknown>,done:string){void call('roomArrange',args).then(()=>setNote(done),fail);}
 // Move to seat: the two chats change seats, so the number keys stay where the owner wants them.
 function seat(tile:RoomTile,to:number){
  const order=[...seats.current],from=order.indexOf(tile.id);if(from<0||from===to||!order[to])return;
  [order[from],order[to]]=[order[to],order[from]];seats.current=order;setMoved(count=>count+1);arrange({action:'seats',seats:order},name(tile)+' is now on '+(to+1)+'.');
 }
 // Swap for: another chat takes this seat; this one leaves, and is listed under Swap for to come back.
 function swap(tile:RoomTile,other:{id:string;app:string;title:string}){
  seats.current=seats.current.map(id=>id===tile.id?other.id:id);setMoved(count=>count+1);
  arrange({action:'swap',chatId:tile.id,other:other.id},(other.app||other.title)+' took seat '+(tiles.indexOf(tile)+1)+'. '+name(tile)+' is under Swap for.');
 }
 const menuTile=menu?tiles.find(tile=>tile.id===menu.chatId):undefined;
 const tileMenu=((tile:RoomTile|undefined,open:TileMenu|null):{head:MenuHead;quick:MenuItem[];items:MenuItem[]}|null=>{
  if(!tile||!open||!room)return null;
  const keeps=!!room.places?.kept.includes(tile.id),mute=!!room.places?.muted.includes(tile.id),reply=open.reply,act=(run:()=>void)=>()=>{shutMenu();run();};
  const others=(chat:RoomView['spare'][number],back=false):MenuItem=>({label:chat.app||chat.title,hint:chat.app?chat.title:undefined,icon:back?'restart':'swap',action:act(()=>swap(tile,chat))});
  return {
   head:{mark:<LineTile chatId={tile.id} name={name(tile)} apps={apps} size={18}/>,title:name(tile),detail:[tile.app?tile.title:'',STAND[tile.stand]].filter(Boolean).join(' · ')},
   quick:[
    tile.stand==='speaking'?{label:'Skip',icon:'skip',key:'P',title:'End its reply. It counts as heard.',action:act(()=>skipReply(tile))}:{label:playWord(tile),icon:tile.again&&!tile.entry?'restart':'play',key:'P',disabled:!room.engine,title:room.engine?undefined:'Install the voice in Voices to hear replies',action:act(()=>play(tile))},
    {label:keeps?'Let it leave its seat':'Keep in the Room',short:'Keep',icon:'pin',key:'K',on:keeps,title:keeps?'Newer chats may take its seat again':'It keeps its seat, however long it is quiet',action:act(()=>arrange({action:'keep',chatId:tile.id},keeps?name(tile)+' may leave its seat again.':name(tile)+' keeps seat '+(tiles.indexOf(tile)+1)+'.'))},
    {label:mute?'Unmute':'Mute',short:mute?'Unmute':'Mute',icon:'mute',key:'M',on:mute,title:mute?'Its replies are read aloud by themselves again':'Its replies wait until you press it',action:act(()=>arrange({action:'mute',chatId:tile.id},mute?name(tile)+' is read aloud again.':name(tile)+' is muted. Press it to hear a reply.'))},
   ],
   items:bands(
    [!!tile.models.length&&{label:'Model',icon:'models',children:modelRows(tile)},
     {label:'Voice',icon:'voice',disabled:!tile.app||!room.voices?.length,title:tile.app?undefined:'This chat has no app, so it speaks in the default voice. Pick that in Voices.',children:[{label:'The voice of every '+tile.app+' chat',icon:'voice',info:true},...(room.voices||[]).map((voice):MenuItem=>({label:voice.name,icon:'voice',checked:voice.name===tile.voice,action:act(()=>void call('roomVoice',{chatId:tile.id,voice:voice.id}).then(()=>setNote('Every '+tile.app+' chat now speaks as '+voice.name+'.'),fail))}))]}],
    [{label:'Open chat',icon:'popout',key:'O',action:act(()=>void call('roomOpenChat',{chatId:tile.id}).catch(fail))},
     {label:'Copy last reply',icon:'copy',key:'C',disabled:!reply?.text,title:reply?(reply.text?undefined:'It has no reply yet'):'Reading its reply…',action:act(()=>void navigator.clipboard.writeText(reply!.text).then(()=>setNote('Copied '+name(tile)+'\'s last reply.'),fail))},
     reply?.links.length===1&&{label:'Preview link in browser',icon:'globe',key:'B',title:reply.links[0],action:act(()=>browse(tile.id,reply.links[0]))},
     !!reply&&reply.links.length>1&&{label:'Preview link in browser',icon:'globe',key:'B',children:reply.links.map((url,index):MenuItem=>({label:url.replace(/^https?:\/\//,''),icon:'globe',key:index<9?String(index+1):undefined,title:url,action:act(()=>browse(tile.id,url))}))}],
    [{label:'Move to seat',icon:'seat',children:tiles.map((other,index):MenuItem=>({label:'Seat '+(index+1),hint:other.id===tile.id?undefined:name(other),icon:'seat',key:String(index+1),checked:other.id===tile.id,action:act(()=>seat(tile,index))}))},
     !!(room.spare?.length||room.removed?.length)&&{label:'Swap for',icon:'swap',children:[...(room.spare||[]).map(chat=>others(chat)),...(room.removed?.length?[{label:'Removed from the Room',icon:'swap',info:true,separator:!!room.spare?.length} as MenuItem,...room.removed.map(chat=>others(chat,true))]:[])]}],
    [{label:'Remove from the Room',icon:'close',key:'Del',danger:true,title:'It leaves the Room until Swap for brings it back. The chat itself is not touched.',action:act(()=>arrange({action:'remove',chatId:tile.id},name(tile)+' left the Room. Swap for brings it back.'))}],
   ),
  };
 })(menuTile,menu);
 const hold=(chatId:string,about:Talk['picture']=null)=>({
  onPointerDown:(event:React.PointerEvent)=>{if(event.button!==0)return;event.preventDefault();event.stopPropagation();try{event.currentTarget.setPointerCapture(event.pointerId);}catch{/* a pointer that cannot be held still talks */}talkStart(chatId,about);},
  onPointerUp:(event:React.PointerEvent)=>{if(event.button===0)talkEnd();},onPointerCancel:()=>talkCancel(),onClick:(event:React.MouseEvent)=>event.stopPropagation(),
 });

 // Keys, as on the tiles: 1 to 6 press a chat, Space is the Talk button, Esc closes a large picture or cancels.
 const keys=useRef({down:(_:KeyboardEvent)=>{},up:(_:KeyboardEvent)=>{}});
 keys.current={
  down:event=>{
   if(event.ctrlKey||event.metaKey||event.altKey||(event.target as HTMLElement).closest?.('input,textarea,select,.kit-menu'))return;
   if(event.key===' '){event.preventDefault();if(!event.repeat&&picked)talkStart(picked.id);}
   else if(event.key==='Escape'){if(large)setLarge(null);else talkCancel();}
   else if(/^[1-9]$/.test(event.key)&&tiles[Number(event.key)-1])press(tiles[Number(event.key)-1]);
  },
  up:event=>{if(event.key===' ')talkEnd();},
 };
 useEffect(()=>{
  const down=(event:KeyboardEvent)=>keys.current.down(event),up=(event:KeyboardEvent)=>keys.current.up(event);
  window.addEventListener('keydown',down);window.addEventListener('keyup',up);
  return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);};
 },[]);

 if(!room)return <p className="room-opening" role={error?'alert':'status'}>{error||'Opening the Room…'}</p>;
 // live: somebody is speaking. stageLive: it is the chat on the stage.
 const waiting=line.waiting.length,live=!!line.speaking,stageLive=!!reading&&reading===line.speaking;
 const summary=(waiting?waiting+' waiting':'Nothing waiting')+(onFloor?' · '+(floorTile?name(floorTile):onFloor.app||onFloor.title)+(live?' speaking':' paused'):'');
 const count=(tile:RoomTile)=>[line.speaking,...line.waiting,...line.aside,...line.heard].find(row=>row&&row.id===(tile.entry||tile.again))?.pictures||0;
 const rate=RATES[(RATES.indexOf(line.rate)+1)%RATES.length];
 const openLarge=pictures.findIndex(row=>row.href===large),largeShown=openLarge>=0?picture(openLarge):null;
 // The foot's button: Skip while a reply is being read or held part-way (it counts as heard), else Play for the chat
 // on the stage, when it has a reply to read.
 const footSkip=!!onFloor,footWord=footSkip?'Skip':playWord(subject),canPlay=!!room.engine&&!talk&&!!subject&&(!!subject.entry||!!subject.again||(last?.chatId===subject.id&&!!last.turnId));

 return <section className="room-window" aria-label="The Room">
  <header className="titlebar"><LineWave still={!live}/><span className="room-title">Room</span><small className="room-summary">{summary}</small>
   <div className="window-actions"><Switch checked={line.turns} ariaLabel="Read in turn" title="On: replies are read one after another by themselves. Off: a reply waits until you press its chat." label="Read in turn" onChange={on=>void call('lineTurns',{on}).catch(fail)}/><Switch checked={room.updates!==false} ariaLabel="Read updates aloud" title="On: a working chat on the stage says its update lines when nothing else is being read. Off: they are only shown." label="Read updates" onChange={on=>void call('roomReadUpdates',{on}).catch(fail)}/><button className="room-pin" aria-label="Keep on top" aria-pressed={room.onTop} title={room.onTop?'The Room stays above your other windows. Click to let it go behind them.':'Keep the Room above your other windows'} onClick={()=>void call('roomPin',{on:!room.onTop}).catch(fail)}><Icon name="pin"/></button><button aria-label="Minimize" onClick={()=>void call('window',{action:'minimize'}).catch(fail)}>—</button><button aria-label="Close window" onClick={()=>void call('window',{action:'close'}).catch(fail)}>×</button></div>
  </header>
  <div className="room-call">
   <section className={'room-stage'+(talk?' is-talk':stageLive?' is-speaking':reading?' is-paused':'')+(menu&&menu.chatId===subject?.id?' is-menu':'')} aria-live="polite" onContextMenu={event=>{if(!subject||talk||(event.target as HTMLElement).closest('a,.room-pic,.room-large'))return;event.preventDefault();openMenu(subject,event.clientX,event.clientY);}}>
    <div className="room-stage-top">
     <LineTile chatId={subject?.id||''} name={name(subject)} apps={apps} size={84}/>
     <div className="room-who"><small>{talk?'You, to':stageLive?'Speaking':reading?'Paused':subject?STAND[subject.stand]:''}{(talk||stageLive)&&<LineWave/>}</small><h2>{name(subject)||'No chats yet'}</h2>
      <p>{[subject?.app?subject.title:'',subject?.voice?subject.voice+' voice':'',!talk&&pictures.length?pictures.length+(pictures.length===1?' picture':' pictures'):''].filter(Boolean).join(' · ')}</p>
      {!talk&&subject&&!!subject.models.length&&<button type="button" className="room-model" aria-haspopup="menu" aria-expanded={!!models} title="The model this chat answers with. Click to choose another." onClick={event=>{if(performance.now()-shutAt.current<300)return;const box=event.currentTarget.getBoundingClientRect();setModels({x:box.left,y:box.bottom+4});}}><span>Model</span>{modelSummary(subject)}<Icon name="caret"/></button>}</div>
     {/* The top right corner (Koan 2026-12-19): what a working chat is on now, in its chat's words (Thinking · the
        step), and Preview in browser for the reply's links, several of them listed. */}
     {!talk&&(subject?.state==='working'||!!staged?.chatId&&!!stageLinks.length)&&<div className="room-corner">
      {subject?.state==='working'&&<span className="room-doing" role="status" title={subject.doing||'Working'}><i aria-hidden="true"/><b>Thinking</b><span>{subject.doing||'Working'}</span></span>}
      {!talk&&!!staged?.chatId&&!!stageLinks.length&&<Button variant="outline" className="room-button room-browse" icon="globe" aria-haspopup={stageLinks.length>1?'menu':undefined} aria-expanded={stageLinks.length>1?!!links:undefined} title={stageLinks.length===1?stageLinks[0]:stageLinks.length+' links in this reply'} onClick={event=>{if(stageLinks.length===1){browse(staged!.chatId,stageLinks[0]);return;}const box=event.currentTarget.getBoundingClientRect();setLinks({x:box.left,y:box.bottom+4});}}>Preview in browser</Button>}
     </div>}
    </div>
    {!!update&&!reading&&<p className="room-update" role="status" title={update.text}>{update.text}</p>}
    {talk?<div className="room-read room-mine"><div>{talk.picture&&<span className="room-pic is-chip"><img alt="" src={talk.picture.url} draggable={false}/></span>}<b>You{talk.picture?', about picture '+talk.picture.number:''}</b><span className="room-said">{words||(dictation.phase==='connecting'?'Connecting…':'…')}</span></div></div>
    :staged?<>
     <div ref={read} className={'room-read'+(reading?'':' is-kept')+(markdown?' is-words':'')} onScroll={scrolled} onWheel={touched} onPointerDown={touched} onPointerMove={event=>{if(event.buttons)touched();}} onKeyDown={touched}>{markdown?<RoomWords text={markdown} pieces={staged.text} piece={staged.piece} live={stageLive} link={url=>browse(staged.chatId,url)} onRange={range=>{lit.current=range;}}/>:staged.text.map((piece,index)=><span key={index} className={index===staged.piece?'on':index<staged.piece?'done':undefined}>{piece}{pictures.map((row,number)=>row.piece===index?<i key={number} className="room-mark"><Icon name="image"/>{number+1}</i>:null)} </span>)}</div>
     {!!pictures.length&&<div className="room-pics">{pictures.map((row,number)=>{
      const view=picture(number),title=view?.name||'Picture '+(number+1);
      return <span key={row.href+number} role="button" tabIndex={0} className={'room-pic'+(row.piece===staged.piece&&stageLive?' is-lit':'')} title="Click to see it large" onClick={()=>view&&setLarge(row.href)} onKeyDown={event=>{if(event.key==='Enter'&&view)setLarge(row.href);}}>
       {view?.kind==='image'?<img alt={title} src={view.url} draggable={false}/>:view?.kind==='html'?<span className="room-pic-page"><iframe src={view.url} title={title} sandbox="allow-scripts" tabIndex={-1} loading="lazy"/></span>:<span className="room-pic-none">{view===null?'This picture could not be shown':view?title:'Loading…'}</span>}
       <em>{number+1}</em><small>{title}</small>
       {view?.kind==='image'&&staged.chatId&&<span className="room-pic-mic" role="button" aria-label={'Hold to talk about picture '+(number+1)} title="Hold to talk about this picture" {...hold(staged.chatId,{name:title,number:number+1,url:view.url})}><Icon name="microphone"/></span>}
      </span>;
     })}</div>}
    </>
    :<div className="room-read is-idle">{subject?IDLE[subject.stand]:'Open a chat and it will appear here.'}</div>}
    <div className="room-bar"><i style={{width:talk||!reading?0:Math.round((reading.piece+(stageLive?1:0))/reading.text.length*100)+'%'}}/></div>
    <div className="room-times"><span>{talk?'Let go to send. Esc cancels.':reading?'Part '+(reading.piece+1)+' of '+reading.text.length:kept&&subject?IDLE[subject.stand]:''}</span>
     <span>{!room.engine?'Install the voice in Voices to hear replies':''}</span></div>
    {/* Large: a picture, or a page the reply shows, live as its chat shows it, with Open in browser (Koan 2026-12-19:
        a page showed only its name). A click beside it closes it. */}
    {large&&largeShown&&<div className={'room-large'+(largeShown.kind==='html'?' is-page':'')} role="dialog" aria-label={largeShown.name} onClick={()=>setLarge(null)}>
     <figure onClick={event=>{if(largeShown.kind==='html')event.stopPropagation();}}>{largeShown.kind==='image'?<img alt={largeShown.name} src={largeShown.url} draggable={false}/>:<iframe src={largeShown.url} title={largeShown.name} sandbox="allow-scripts"/>}<figcaption><b>{name(subject)}</b> · {largeShown.name} · {openLarge+1} of {pictures.length}</figcaption></figure>
     <div className="room-large-tools">
      {largeShown.kind==='html'&&!!staged?.turnId&&<Button variant="outline" className="room-button" icon="globe" onClick={event=>{event.stopPropagation();void call('roomOpenPreview',{turnId:staged.turnId,href:pictures[openLarge].href}).catch(fail);}}>Open in browser</Button>}
      {pictures.length>1&&<Button variant="outline" className="room-button" icon="skip" onClick={event=>{event.stopPropagation();setLarge(pictures[(openLarge+1)%pictures.length].href);}}>Next picture</Button>}
     </div>
    </div>}
   </section>
   <div className="room-strip">{tiles.map((tile,index)=>{
    const talking=talk?.chatId===tile.id,found=count(tile);
    const keeps=!!room.places?.kept.includes(tile.id),mute=!!room.places?.muted.includes(tile.id);
    return <div key={tile.id} data-chat-id={tile.id} role="button" tabIndex={0} aria-haspopup="menu" className={'room-card is-'+(talking?'talk':tile.stand)+(picked?.id===tile.id?' is-picked':'')+(menu?.chatId===tile.id?' is-menu':'')} title={PRESS[tile.stand]+(tile.state==='working'&&tile.doing?'. Now: '+tile.doing:'')+'. Right-click for more.'} onClick={()=>press(tile)} onContextMenu={event=>{event.preventDefault();openMenu(tile,event.clientX,event.clientY);}} onKeyDown={event=>{if(event.key==='Enter')press(tile);else if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'){event.preventDefault();const box=event.currentTarget.getBoundingClientRect();openMenu(tile,box.left+box.width/2,box.top+box.height/2);}}}>
     <kbd>{index+1}</kbd>
     {talking?null:tile.stand==='speaking'?<span className="room-badge is-live"><LineWave/></span>:tile.stand==='waiting'?<span className="room-badge is-order">{tile.order}</span>:tile.stand==='aside'?<span className="room-badge is-aside"><Icon name="pause"/></span>:tile.stand==='working'?<span className="room-badge"><span className="kit-spinner"/></span>:tile.stand==='needs'?<span className="room-badge is-needs">!</span>:tile.stand==='heard'?<span className="room-badge is-heard"><Icon name="check"/></span>:null}
     <LineTile chatId={tile.id} name={name(tile)} apps={apps} size={40}/>
     <b>{name(tile)}</b>{!!tile.app&&<span className="room-card-title" title={tile.title}>{tile.title}</span>}<small>{talking?'Listening to you':STAND[tile.stand]}</small>
     {(!!found||keeps||mute)&&<span className="room-card-pics">{!!found&&<span title={found+(found===1?' picture':' pictures')+' in this reply'}><Icon name="image"/>{found}</span>}{keeps&&<span title="Kept in the Room"><Icon name="pin"/></span>}{mute&&<span title="Muted: its replies wait until you press it"><Icon name="mute"/></span>}</span>}
     <span className="room-card-mic" role="button" aria-label={'Hold to talk to '+name(tile)} title={'Hold to talk to '+name(tile)} {...hold(tile.id)}><Icon name="microphone"/></span>
    </div>;
   })}</div>
  </div>
  <footer className="room-foot">
   {/* The foot's buttons are the kit's Button (Koan 2026-12-19). Hold the line / Carry on, and Skip while a reply is
       read / Play when none is: each says one of its words, as wide as the longest, so it never moves. */}
   <div className="room-tools"><Button variant="outline" className="room-button room-hold" words={HOLD_WORDS} word={line.held?'Carry on':'Hold the line'} onClick={()=>void call('lineHold',{on:!line.held}).catch(fail)}/>
    <Button variant="outline" className="room-button room-play" words={PLAY_WORDS} word={footWord} disabled={!footSkip&&!canPlay} title={footSkip?'End the reply being read. It counts as heard.':canPlay?footWord+': '+name(subject)+'\'s last reply':'Nothing to play'} onClick={()=>footSkip?void call(onFloor!.chatId?'lineDone':'lineSkip',{chatId:onFloor!.chatId}).catch(fail):subject&&play(subject)}/></div>
   <button type="button" className={'room-talk'+(talk?' is-on':'')} disabled={!picked} aria-pressed={!!talk} {...(picked?hold(picked.id):{})}><Icon name="microphone"/><span>{talk?'Talking to '+name(subject):picked?'Hold to talk to '+name(picked):'Hold to talk'}</span><kbd>Space</kbd></button>
   <div className="room-tools is-end">{room.engine==='kokoro'&&<Button variant="outline" className="room-button" title="Reading speed" words={RATES.map(each=>({label:each+'× speed'}))} word={line.rate+'× speed'} onClick={()=>void call('lineRate',{rate}).catch(fail)}/>}<Button variant="outline" className="room-button" icon="popout" disabled={!subject} onClick={()=>subject&&void call('roomOpenChat',{chatId:subject.id}).catch(fail)}>Open chat</Button></div>
  </footer>
  {(error||dictation.problem||note)&&<p className={'room-note'+(error||dictation.problem?' is-error':'')} role={error||dictation.problem?'alert':'status'}>{error||(dictation.problem?dictation.problem.title+' '+dictation.problem.detail:note)}</p>}
  {models&&subject&&<Menu x={models.x} y={models.y} label={'The model '+name(subject)+' answers with'} items={modelItems} close={shutModels}/>}
  {menu&&tileMenu&&<Menu x={menu.x} y={menu.y} label={'Actions for '+tileMenu.head.title} head={tileMenu.head} quick={tileMenu.quick} items={tileMenu.items} close={shutMenu}/>}
  {links&&staged?.chatId&&stageLinks.length>1&&<Menu x={links.x} y={links.y} label="Links in this reply" items={stageLinks.map((url,index):MenuItem=>({label:url.replace(/^https?:\/\//,''),icon:'globe',key:index<9?String(index+1):undefined,title:url,action:()=>{setLinks(null);browse(staged.chatId,url);}}))} close={()=>setLinks(null)}/>}
  <textarea ref={box} className="room-box" aria-hidden="true" tabIndex={-1} readOnly value={words}/>
 </section>;
}
