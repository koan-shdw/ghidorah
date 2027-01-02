// The Room's window (Koan 2026-12-22, his pick: version 2 of the mockup, notes/mockups/room-2). Every chat is a card
// on one wall, its icon and name always top left. A chat with something to say puts its hand up: amber when it is
// stopped until he answers (a question, an approval, a plan), blue when it only has news. Hands speak in turn by
// themselves, those stopped on him first. A click turns to a chat (it reads what it has, or the line is held so he
// can talk to it); a double click opens it beside the wall, which becomes a column. Its answers are buttons on the
// card. The Talk bar says who hears him and is one gesture, as Video Dancer's Co-Director has it (Koan 2026-12-24): a
// tap listens until the next tap, a hold until it is let go, and either sends his words at once. Stop keeps them on
// the bar instead, where he can say more, send or discard them. Dragging a card between two others moves its seat;
// dropping it on one lets that one read it. The line itself is main's (voice-line.ts); this window shows it and
// steers it.
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {errorText} from './error-text';
import {DICTATION_LANGUAGES,dictationChoice,microphones,useDictation} from './dictation';
import {DictationWaves} from './dictation-waves';
import {Button,Icon,Menu,type ButtonWord,type MenuHead,type MenuItem} from './kit';
import {watchLook} from './look';
import {bands} from './menu-grammar';
import {lookKey,modelSummary,roomLooks,roomTiles,type RoomAsk,type RoomOption,type RoomTile,type RoomView} from './room';
import type {SavedApp} from './saved-apps';
import {speaker} from './speaker';
import {RATES,type LinePicture,type LineSpoken} from './voice-line';
import {replyLinks,RoomLinks,RoomWords} from './room-words';
import {LineTile,LineWave,useLine} from './voice-line-ui';
import './room.css';

const api=window.desktop;
type Apps=Pick<SavedApp,'name'|'icon'|'chatIds'>[];
type Shown={url:string;name:string;kind:'image'|'html'};
// picture: the picture or page of a reply his words are about (page: it is a page; change: he asks for changes to it).
type Talk={chatId:string;picture:{name:string;number:number;url:string;page?:boolean;change?:boolean}|null};
// The picture or page open large: the chat and the reply it belongs to.
type Large={chatId:string;turnId:string;href:string};
// What he said that has not gone: kept by Stop (or by a dictation that ended by itself, or a send that was refused)
// on the Talk bar until he sends or discards it. Talking again adds to it.
type Unsent={to:Talk;text:string};
// A card being dragged: where the pointer is, the card under it and the part of that card (its edges move the seat,
// its middle lets that chat read the dragged one).
type Drag={id:string;x:number;y:number;over:string;where:'before'|'after'|'on'|''};
// A chat's last reply as main reads it from the chat (roomReply).
// text: the reply as written, drawn as its chat draws it.
type Last={chatId:string;turnId:string;pieces:string[];pictures:LinePicture[];text:string};
// The card menu (Koan 2026-12-19, his pick: V3 of the mockup): where it opens, for which chat, and that chat's last
// reply (for Copy and its links) once main has read it.
type TileMenu={x:number;y:number;chatId:string;reply:{text:string;links:string[]}|null};
const failure=(error:unknown)=>errorText(error);
const call=(method:string,args?:any)=>api.invoke(method,args);
const STAND:Record<RoomTile['stand'],string>={speaking:'Speaking',waiting:'Hand up',aside:'Half heard',heard:'Heard',working:'Working',needs:'Needs you',news:'New reply',quiet:'Quiet'};
const IDLE:Record<RoomTile['stand'],string>={speaking:'Its reply is being read.',waiting:'It has something to say. Press it to hear it now.',aside:'You left its reply part-way through. Press it to carry on from there.',heard:'You have heard its last reply.',working:'Writing its reply. Its hand goes up when it is done.',needs:'It is waiting for you. Answer in its chat, or talk to it here.',news:'It has a reply you have not read.',quiet:'Nothing new from this chat.'};
const HOLD_WORDS:ButtonWord[]=[{label:'Hold the line',icon:'pause'},{label:'Carry on',icon:'play'}];
const PLAY_WORDS:ButtonWord[]=[{label:'Skip',icon:'skip'},{label:'Play again',icon:'restart'},{label:'Play',icon:'play'}];
const PRESS:Record<RoomTile['stand'],string>={speaking:'Speaking now',waiting:'Hear it now',aside:'Carry on from where you left it',heard:'Turn to it to talk to it',working:'Turn to it to talk to it',needs:'Turn to it to talk to it',news:'Turn to it to talk to it',quiet:'Turn to it to talk to it'};
// A press of Talk let go sooner than this was a tap (it keeps listening); held longer it was a hold (letting go sends).
// The same length as Video Dancer's Co-Director.
const TALK_HOLD=350;
// "6 min", "1 h 20": how long ago a moment was.
const since=(from:number,now:number)=>{const minutes=Math.max(0,Math.floor((now-from)/60000));return minutes<1?'now':minutes<60?minutes+' min':Math.floor(minutes/60)+' h '+String(minutes%60).padStart(2,'0');};

// TWO WAYS TO SET A SENTENCE (Koan 2026-12-22: no mix of sizes; ordinary text, and a quote once it is short enough).
// Ordinary text sits top left at one reading size. A sentence short enough
// to stand alone (three lines or fewer at the quote size, with nothing else to share its box) is set as a quote: one
// larger size, the same on every card, in the middle of its box. The choice comes from the words and the box alone,
// so it holds while they are read. Ordinary text too long for its box runs on below, and the box follows the piece
// being read. The size is set here, on the sentence: it comes from the width of its box.
const quotes=new Map<string,number>();
function fitAll(root:HTMLElement|null){
 if(!root)return;
 for(const box of root.querySelectorAll<HTMLElement>('.room-fit')){
  const words=box.firstElementChild as HTMLElement|null,w=box.clientWidth,h=box.clientHeight;if(!words||!w||!h)continue;
  const wide=box.classList.contains('room-read'),plain=box.dataset.plain==='1',key=(wide?'s':'c')+w+'x'+h+(plain?'p':'')+'|'+words.textContent;
  if(words.dataset.fit!==key){
   let size=quotes.get(key);
   if(size===undefined){
    size=0;
    if(!plain&&words.textContent?.trim()){
     const big=wide?Math.max(28,Math.min(40,Math.round(w*.04))):Math.max(26,Math.min(38,Math.round(w*.105)));
     box.dataset.quote='1';words.style.fontSize=big+'px';
     if(words.offsetHeight<=Math.min(h,big*1.12*3+big*(wide?.7:.45)+4)&&words.scrollWidth<=w+1)size=big;
    }
    if(quotes.size>500)quotes.clear();quotes.set(key,size);
   }
   if(size)box.dataset.quote='1';else delete box.dataset.quote;
   words.style.fontSize=size?size+'px':'';words.dataset.fit=key;box.dataset.on='';
   if(!wide)box.scrollTop=0;
   box.toggleAttribute('data-over',words.offsetHeight>h+1);
  }
  // A card whose words run on below follows the piece being read; the open chat follows its own (see read below).
  if(wide)continue;
  const on=box.hasAttribute('data-over')?words.querySelector<HTMLElement>('.on'):null,top=on?String(on.offsetTop):'';
  if(on&&box.dataset.on!==top){box.dataset.on=top;box.scrollTop=Math.max(0,on.offsetTop-h*.2);}
 }
}

export function RoomWindow(){
 const line=useLine();
 const [room,setRoom]=useState<RoomView|null>(null),[apps,setApps]=useState<Apps>([]),[note,setNote]=useState(''),[error,setError]=useState('');
 // target: the chat pressed last. open: the chat open beside the wall ('' for the wall alone).
 const [target,setTarget]=useState(''),[open,setOpen]=useState(''),[talk,setTalk]=useState<Talk|null>(null),[words,setWords]=useState(''),[large,setLarge]=useState<Large|null>(null);
 // approved: the pictures and pages he approved (each as lookKey): they have left their stack. Kept by the window.
 const [approved,setApproved]=useState<string[]>(()=>{try{const list=JSON.parse(localStorage.getItem('room-approved')||'[]');return Array.isArray(list)?list.filter(each=>typeof each==='string'):[];}catch{return [];}}),approving=useRef(false);
 // held: the press of Talk has lasted long enough to be a hold. ending: he has finished talking, and once the last
 // words are in they are sent or kept.
 const [unsent,setUnsent]=useState<Unsent|null>(null),[held,setHeld]=useState(false),[ending,setEnding]=useState<''|'send'|'keep'>(''),[attach,setAttach]=useState<{from:string;to:string}|null>(null),[drag,setDrag]=useState<Drag|null>(null);
 const [shown,setShown]=useState<Record<string,Shown|null>>({}),[last,setLast]=useState<Last|null>(null),[now,setNow]=useState(()=>Date.now());
 // models: where the model box's list is open (under the box). shutAt: when it last closed, so the press that closes
 // it does not open it again.
 const [models,setModels]=useState<{x:number;y:number}|null>(null),shutAt=useRef(0),shutModels=useRef(()=>{shutAt.current=performance.now();setModels(null);}).current;
 // menu: the card menu; links: the open chat's list of links, open under its button; settings: the Room's own menu.
 const [menu,setMenu]=useState<TileMenu|null>(null),[links,setLinks]=useState<{x:number;y:number}|null>(null),[settings,setSettings]=useState<{x:number;y:number}|null>(null);
 // micMenu: the Talk bar's own menu (a right-click): the microphone and the language it listens in.
 const [micMenu,setMicMenu]=useState<{x:number;y:number;mics:MediaDeviceInfo[]}|null>(null);
 const spoken=useRef(''),box=useRef<HTMLTextAreaElement>(null),asked=useRef(new Set<string>()),root=useRef<HTMLElement>(null);
 // The open chat's words scroll: they follow the piece being read until the owner scrolls away himself (hand: when he
 // last moved them; own: he has scrolled the piece being read out of sight).
 // lit: where the piece being read is drawn, in a reply drawn as its chat draws it (room-words.tsx).
 const read=useRef<HTMLDivElement>(null),hand=useRef(0),own=useRef(false),lit=useRef<Range|null>(null);
 // turned: the line is held because he turned to a chat with nothing to read; it is let go once he has spoken.
 // dragged: when a drag last ended, so its last click turns to no chat. answering: an answer is on its way.
 const turned=useRef(false),dragged=useRef(0),answering=useRef(false),said=useRef(new Set<string>());
 const fail=(problem:unknown)=>setError(failure(problem));
 spoken.current=words;

 useEffect(()=>{
  const look=watchLook();document.title='Room';
  // A reply whose own window has gone is read here, so this window listens for the floor too.
  const quiet=speaker.onHush(()=>{});
  void call('roomState').then(state=>{setRoom(state.room);setApps(state.apps||[]);}).catch(fail);
  const stop=api.subscribe(next=>{if(next.room)setRoom(next.room);if(next.roomApps)setApps(next.roomApps);});
  // The minutes on the cards move on.
  const clock=setInterval(()=>setNow(Date.now()),20000);
  return()=>{look();stop();quiet();speaker.stop();clearInterval(clock);};
 },[]);
 useEffect(()=>{if(!note)return;const timer=setTimeout(()=>setNote(''),3600);return()=>clearTimeout(timer);},[note]);

 // The cards are sorted as they change (roomTiles; Koan 2026-12-28). While he drags one, has a card's menu open or is
 // talking they stay where they are, so nothing moves under his hand; a card that comes meanwhile sits last till then.
 const sorted=useMemo(()=>room?roomTiles(room,line):[],[room,line]),order=useRef<string[]>([]),still=!!drag||!!menu||!!talk;
 const tiles=useMemo(()=>{
  if(!still)return sorted;
  const at=(id:string)=>{const index=order.current.indexOf(id);return index<0?order.current.length:index;};
  return [...sorted].sort((a,b)=>at(a.id)-at(b.id));
 },[sorted,still]);
 order.current=tiles.map(tile=>tile.id);
 const holds=(tile:RoomTile)=>!!room?.places?.held?.some(row=>row.id===tile.id);
 // onFloor: the reply the line is reading, or holding part-way while the line is held or a window records.
 const onFloor:LineSpoken|null=line.speaking||line.paused,floorTile=tiles.find(tile=>tile.id===onFloor?.chatId);
 // subject: the chat open beside the wall. picked: the chat the Talk bar talks to: the open one, else the one pressed
 // last, else the one speaking, else the first card.
 const subject=tiles.find(tile=>tile.id===open),picked=subject||tiles.find(tile=>tile.id===target)||floorTile||tiles[0];
 // Whoever takes the floor becomes the chat picked, as in a call, until the owner turns to a chat that has nothing to
 // read (to talk to it): then that chat stays picked while the line waits.
 const following=useRef(true);
 useEffect(()=>{if(line.speaking?.chatId&&!talk&&!unsent&&following.current)setTarget(line.speaking.chatId);},[line.speaking?.id]);
 // The selected card is who he talks to, and no other (Koan 2026-12-24). So words kept on the bar are always for the
 // selected card: when another card is selected, by a press or because theirs left the Room, they go with it. A
 // picture they were about stays behind with its own chat.
 useEffect(()=>{if(unsent&&!talk&&picked&&picked.id!==unsent.to.chatId)setUnsent({to:{chatId:picked.id,picture:null},text:unsent.text});},[picked?.id,unsent,!!talk]);
 // A chat that left the Room is no longer open; while one is open only it speaks by itself, the others wait.
 useEffect(()=>{if(open&&room&&!tiles.some(tile=>tile.id===open))setOpen('');},[open,tiles]);
 useEffect(()=>{if(room)void call('lineOnly',{chatId:open}).catch(()=>{});},[open,!!room]);
 const name=(tile?:RoomTile)=>tile?tile.app||tile.title:'';
 // The open chat shows its reply while that is the one on the floor.
 const reading:LineSpoken|null=subject&&onFloor?.chatId===subject.id?onFloor:null;

 // The open chat's last reply stays there, greyed, while nothing of it is being read (Koan 2026-12-13). Main reads it
 // from the chat, again whenever the chat's standing changes, so a reply the Room never read is there too.
 useEffect(()=>{
  const chatId=subject?.id||'';if(!chatId){setLast(null);return;}
  let current=true;
  void call('roomReply',{chatId}).then((value:Omit<Last,'chatId'>)=>{if(current)setLast({chatId,...value});},()=>{if(current)setLast(null);});
  return()=>{current=false;};
 },[subject?.id,subject?.stand,subject?.entry,subject?.again]);
 // A working chat's newest update line (Koan 2026-12-20) is said when nothing else is being read and its switch is on
 // (main checks the rest, and says each line once): the open chat's, or on the wall any working chat's.
 const updates=(subject?[subject]:tiles).filter(tile=>tile.state==='working'&&tile.said).map(tile=>({chatId:tile.id,turnId:tile.said!.turnId,key:tile.id+' '+tile.said!.text}));
 useEffect(()=>{
  // (line.next, not everyone waiting: a muted chat's reply waits for a press and holds no one up.)
  if(room?.updates===false||talk||unsent||line.speaking||line.paused||line.next)return;
  for(const update of updates)if(!said.current.has(update.key)){said.current.add(update.key);void call('roomSay',{chatId:update.chatId,turnId:update.turnId}).catch(()=>{});break;}
 },[updates.map(update=>update.key).join('\n'),!!line.speaking,line.next]);
 // A seated chat's reply is done: its hand goes up, whichever window shows the chat (roomHand; Koan 2026-12-28).
 // writing: the replies seen being written, each by its message. One main still calls live is asked about again.
 const writing=useRef(new Map<string,string>()),replies=tiles.map(tile=>tile.id+' '+(tile.reply||'')).join('\n');
 useEffect(()=>{
  const now=new Map(tiles.map(tile=>[tile.id,tile.reply||'']));
  for(const [turnId,chatId] of [...writing.current])if(now.get(chatId)!==turnId){
   writing.current.delete(turnId);
   void call('roomHand',{chatId,turnId}).then((result:{live?:boolean})=>{if(result?.live)writing.current.set(turnId,chatId);},()=>{});
  }
  for(const [chatId,turnId] of now)if(turnId)writing.current.set(turnId,chatId);
 },[replies]);
 // A chat stopped until he answers says so, ahead of those that only have news (main says each once); one answered
 // elsewhere leaves the line unread.
 const asks=tiles.filter(tile=>tile.ask).map(tile=>tile.id+' '+tile.ask!.id).join('\n'),askedFor=useRef(new Map<string,string>());
 useEffect(()=>{
  const waiting=new Map(tiles.filter(tile=>tile.ask).map(tile=>[tile.ask!.id,tile.id]));
  for(const [id,chatId] of waiting)if(!askedFor.current.has(id)){askedFor.current.set(id,chatId);void call('roomAskSay',{chatId,id}).catch(()=>{});}
  for(const id of [...askedFor.current.keys()])if(!waiting.has(id)){askedFor.current.delete(id);void call('roomAskOver',{id}).catch(()=>{});}
 },[asks]);
 const update=!talk&&subject?.state==='working'?subject.said:undefined;
 // (A chat stopped on him leads with what it asks, not with an older reply.)
 const kept:LineSpoken|null=!reading&&!talk&&subject&&!subject.ask&&last?.chatId===subject.id&&last.pieces.length?{id:'kept '+last.turnId,chatId:subject.id,title:subject.title,app:subject.app,pieces:last.pieces.length,pictures:last.pictures.length,turnId:last.turnId,text:last.pieces,piece:-1,shown:last.pictures}:null;
 // staged: the reply whose words the open chat shows, being read or kept.
 const staged=reading||kept;
 // markdown: the staged reply as written, when main has read it from the chat and the voice reads the very same
 // pieces of it (else its pieces are shown as they are read); stageLinks: its web links.
 const markdown=staged&&last&&last.chatId===staged.chatId&&last.turnId===staged.turnId&&last.pieces.length===staged.text.length&&last.pieces.every((piece,index)=>piece===staged.text[index])?last.text||'':'',stageLinks=markdown?replyLinks(markdown):[];

 // Pictures and pages (Koan 2027-01-02, his pick: version 1 and 1b of notes/mockups/relevant): what a reply still
 // has for him to look at floats as a stack, on the stage for the reply the open chat shows and on its card for each
 // chat's last reply. One he approved, or one that could not be read, is not in it.
 const pictures:LinePicture[]=staged?.shown||[];
 const looksOf=(turnId:string|undefined,hrefs:string[])=>roomLooks(turnId,hrefs,approved).filter(href=>shown[lookKey(turnId!,href)]!==null);
 const stageAll=pictures.map(row=>row.href),stageLooks=looksOf(staged?.turnId,stageAll);
 const cardAll=(tile?:RoomTile)=>tile?.face?[tile.face.href,...(tile.face.more||[])]:[],cardLooks=(tile?:RoomTile)=>looksOf(tile?.face?.turnId,cardAll(tile));
 // large: the one open large, among those its reply still has (the staged reply's, or its chat's last reply's).
 const largeTile=large?tiles.find(tile=>tile.id===large.chatId):undefined,largeOwn=!!large&&!!staged&&staged.chatId===large.chatId&&staged.turnId===large.turnId;
 const largeHrefs=!large?[]:largeOwn?stageLooks:largeTile?.face?.turnId===large.turnId?cardLooks(largeTile):[],largeAt=large?largeHrefs.indexOf(large.href):-1;
 // Each is asked for once, by the message it belongs to: the two a stack shows, and the one open large.
 const wanted=[...tiles.flatMap(tile=>cardLooks(tile).slice(0,2).map(href=>lookKey(tile.face!.turnId,href))),...stageLooks.slice(0,2).map(href=>lookKey(staged!.turnId,href)),...(large?[lookKey(large.turnId,large.href)]:[])].join('\n');
 useEffect(()=>{
  for(const key of wanted?wanted.split('\n'):[]){
   if(asked.current.has(key))continue;asked.current.add(key);
   const cut=key.indexOf(' ');
   void call('roomPicture',{turnId:key.slice(0,cut),href:key.slice(cut+1)}).then((value:Shown)=>setShown(held=>({...held,[key]:value})),()=>setShown(held=>({...held,[key]:null})));
  }
 },[wanted]);
 // The one open large closes when its reply is no longer the one shown, or it has left its stack.
 useEffect(()=>{if(large&&largeAt<0)setLarge(null);},[large,largeAt]);
 useEffect(()=>{setLarge(null);},[open]);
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
 // Every sentence is set as ordinary text or as a quote, again whenever the window draws or changes size.
 useLayoutEffect(()=>{fitAll(root.current);});
 useEffect(()=>{const again=()=>fitAll(root.current);window.addEventListener('resize',again);return()=>window.removeEventListener('resize',again);},[]);

 // Talking: the dictation the message box uses, pointed at the chat picked. Ending it waits for the last words, then
 // sends them as a typed message would go, or keeps them on the Talk bar when it was Stop that ended it.
 const dictation=useDictation({chatId:talk?.chatId||picked?.id||'',draft:words,change:setWords,input:box});
 useEffect(()=>{if(talk)void dictation.start();},[talk]);
 // settled: what he said has been sent, kept or thrown away. A dictation that ends without that (a minute without
 // words, a lost connection, a microphone that would not open) keeps what it heard on the bar.
 // before: the words kept on the bar that he is adding to; Esc then throws away only what he added.
 const began=useRef(false),settled=useRef(true),before=useRef('');
 useEffect(()=>{
  if(dictation.phase!=='idle'){began.current=true;return;}
  if(!began.current)return;began.current=false;
  if(!settled.current&&talk){settled.current=true;const text=spoken.current.trim();if(text)setUnsent({to:talk,text});else{following.current=true;letGo();}}
  setTalk(null);
 },[dictation.phase]);
 // The line he held by turning to a chat goes on once he has spoken to it, or decided not to.
 const letGo=()=>{if(!turned.current)return;turned.current=false;void call('lineHold',{on:false}).catch(()=>{});};
 // to: the chat that hears him, and the picture his words are about. more: the words kept on the bar, which what he
 // says now is added to (the dictation starts with them in its box, as the message box's does). False: it did not start.
 function talkStart(to:Talk,more=''){
  if(talk||!to.chatId)return false;
  if(!room?.listening){setError('Set up listening in Settings › Voice to talk to a chat.');return false;}
  settled.current=false;before.current=more;setEnding('');setError('');setNote('');setWords(more);setUnsent(null);setLarge(null);setMicMenu(null);setTarget(to.chatId);setTalk(to);return true;
 }
 // The last words are in.
 function talkDone(to:Talk,keep:boolean){
  const text=spoken.current.trim();settled.current=true;setTalk(null);
  if(!text){setWords('');following.current=true;letGo();setNote('Nothing was heard, so nothing was sent.');return;}
  if(keep)setUnsent({to,text});else deliver.current({to,text});
 }
 const deliver=useRef((_:Unsent)=>{});
 deliver.current=going=>{
  const to=going.to,tile=tiles.find(row=>row.id===to.chatId),other=attach&&attach.to===to.chatId?tiles.find(row=>row.id===attach.from):undefined;
  setUnsent(kept=>kept===going?null:kept);setWords('');following.current=true;letGo();
  void call('roomSend',{id:crypto.randomUUID(),chatId:to.chatId,text:(to.picture?(to.picture.change?'Please change ':'About ')+(to.picture.page?'the page ':'the picture ')+to.picture.name+' in your reply: ':'')+going.text,...(other?{read:other.id}:{})})
   .then(()=>{if(other)setAttach(null);setNote('Sent to '+name(tile)+(to.picture?', about '+(to.picture.page?'page ':'picture ')+to.picture.number:'')+(other?', with '+name(other)+' to read':'')+'. Its hand goes up when it has answered.');},problem=>{fail(problem);setUnsent(kept=>kept?{to:kept.to,text:going.text+' '+kept.text}:going);});
 };
 function discard(){if(!unsent)return;setUnsent(null);setWords('');dictation.dismiss();following.current=true;letGo();setNote('Discarded. Nothing was sent.');}
 function talkEnd(how:'send'|'keep'='send'){
  const to=talk;if(!to||ending)return;letUp();
  if(dictation.finishThen(()=>talkDone(to,how==='keep'))){setEnding(how);return;}
  // Nothing was listening yet: nothing new was said, and words he had kept before stay on the bar.
  const kept=before.current;settled.current=true;setTalk(null);setWords(kept);if(kept)setUnsent({to,text:kept});
 }
 // Esc while he talks throws the recording away. Words he had kept before it stay on the bar.
 function talkCancel(){
  const to=talk,kept=before.current;if(!to)return;letUp();settled.current=true;dictation.cancel();setTalk(null);setWords(kept);
  if(kept){setUnsent({to,text:kept});setNote('Cancelled. What you said before is still here.');}
  else{following.current=true;letGo();setNote('Cancelled. Nothing was sent.');}
 }
 // One gesture with no setting, as the Co-Director's Talk bar has it: a press (the bar, Space, Ctrl+D, a picture's
 // microphone) starts, or sends when it is already listening; a press that starts and is held past TALK_HOLD is a
 // hold, and letting go of it sends. by: what is pressed, so only its own release counts.
 const down=useRef<{at:number;by:string;timer:ReturnType<typeof setTimeout>}|null>(null);
 function letUp(){const was=down.current;down.current=null;if(was)clearTimeout(was.timer);setHeld(false);return was;}
 // His kept words come first: a second message would take their place.
 const waits=()=>{if(unsent&&!talk)setNote('Send or discard what you said first.');return !!talk||!!unsent;};
 function talkPress(by:string,chatId:string,about:Talk['picture']=null){
  if(talk){talkEnd();return;}
  // Words kept on the bar: Talk adds to them, for the chat they are for (as the Co-Director's box keeps what Stop
  // left in it). A picture's microphone would begin another message, so they come first.
  if(unsent&&about){setNote('Send or discard what you said first.');return;}
  letUp();if(!talkStart(unsent?unsent.to:{chatId,picture:about},unsent?.text))return;
  down.current={at:performance.now(),by,timer:setTimeout(()=>{if(down.current)setHeld(true);},TALK_HOLD)};
 }
 function talkRelease(by:string){if(down.current?.by!==by)return;const was=letUp();if(was&&performance.now()-was.at>=TALK_HOLD)talkEnd();}
 useEffect(()=>()=>clearTimeout(down.current?.timer),[]);
 // Pressing a chat turns to it (Koan 2026-12-12). One with something to read takes the floor: a waiting reply from
 // its start, one left half heard from where it was left. Any other chat stops whoever is speaking, who is set aside
 // half heard, and holds the line so nobody starts while he talks to it (Koan 2026-12-22). A reply already heard is
 // not read again by a press: Play again does that. With a chat open, a press opens the one pressed instead.
 function press(tile:RoomTile){
  if(talk)return;setError('');setTarget(tile.id);if(open)setOpen(tile.id);
  // With words kept on the bar a press only turns to the chat: they are for it now, and nothing is read over them.
  if(unsent){following.current=false;return;}
  const reads=tile.stand==='speaking'||!!tile.entry;following.current=reads;
  if(tile.stand==='speaking')return;
  if(tile.entry){turned.current=false;void call('linePlay',{id:tile.entry}).catch(fail);}
  // (Only when somebody speaks or is about to: a muted chat's waiting reply is no reason to hold the line.)
  else if(line.speaking||line.next){turned.current=true;void call('lineAway',{hold:true}).catch(fail);}
 }
 const openChat=(tile:RoomTile)=>{if(talk)return;setError('');setLarge(null);setTarget(tile.id);setOpen(tile.id);};
 // An answer picked on a card or in the open chat: the same approval or question its chat shows.
 function answer(tile:RoomTile,ask:RoomAsk,option:RoomOption){
  if(answering.current)return;answering.current=true;setError('');
  void call('roomAnswer',{chatId:tile.id,id:ask.id,value:option.value}).then(()=>setNote(name(tile)+': '+option.label+'.'),fail).finally(()=>{answering.current=false;});
 }
 // The model box (Koan 2026-12-15, his pick of the mockup's version 7): the model the open chat answers with.
 // Picking one changes the chat itself, as its chip alone picked in its message box would, so what is said here goes
 // to that model. When a picker picks for the chat, the first row hands the choice back to it; when none does
 // (the start, Koan 2026-12-24) there is no such row, and the checked model is the one the chat stands on.
 useEffect(()=>{setModels(null);},[subject?.id,!!talk]);
 function pickModel(tile:RoomTile,model:string|null,label:string){
  shutModels();setError('');
  void call('roomModel',{chatId:tile.id,model}).then(()=>setNote(model?name(tile)+' now answers with '+label+'. What you say here goes to it.':label+' for '+name(tile)+' from now on.'),fail);
 }
 // A chat's models as a menu: the open chat's model box and the card menu's Model alike.
 const modelRows=(tile:RoomTile):MenuItem[]=>[
  ...(tile.picker?[{label:tile.picker+' picks',icon:'models',checked:!tile.models.some(model=>model.on),action:()=>pickModel(tile,null,tile.picker+' picks')} as MenuItem]:[]),
  ...tile.models.map((model,index):MenuItem=>({label:model.label,icon:'models',checked:model.on,separator:index===0&&!!tile.picker,disabled:!model.usable,title:model.usable?undefined:'Not connected, or held by a limit',action:()=>pickModel(tile,model.id,model.label)})),
 ];
 const modelItems:MenuItem[]=subject&&models?modelRows(subject):[];
 // Skip a chat's reply (Koan 2026-12-13): speaking, paused or left half heard, it is over and counts as heard.
 function skipReply(tile:RoomTile){if(talk)return;setError('');following.current=true;void call('lineDone',{chatId:tile.id}).catch(fail);}
 // Play (Koan 2026-12-19: a reply skipped, or one the Room never read, could not be heard again): a waiting reply
 // takes the floor, one left half heard reads on, one heard is read again from its start, and one the line no longer
 // holds (or never had) is read from the chat. It is always the chat's last reply; main finds it (roomPlay).
 function play(tile:RoomTile){
  if(waits())return;setError('');setTarget(tile.id);following.current=true;turned.current=false;
  void call('roomPlay',{chatId:tile.id}).catch(fail);
 }
 const playWord=(tile?:RoomTile)=>tile?.entry?'Play':tile?.again?'Play again':'Play';
 const browse=(chatId:string,url:string)=>void call('roomBrowse',{chatId,url}).catch(fail);

 // The card menu (Koan 2026-12-19, his pick: V3 of the mockup, in the menu grammar of menu-grammar.ts): on any card
 // or the open chat. Its last reply is read when it opens, for Copy and its links.
 const shutMenu=useRef(()=>setMenu(null)).current;
 function openMenu(tile:RoomTile,x:number,y:number){
  if(waits())return;setError('');setModels(null);setLinks(null);setSettings(null);setMicMenu(null);setMenu({x,y,chatId:tile.id,reply:null});
  void call('roomReply',{chatId:tile.id}).then((value:Omit<Last,'chatId'>)=>setMenu(open=>open?.chatId===tile.id?{...open,reply:{text:value.text||'',links:replyLinks(value.text||'')}}:open)).catch(()=>{});
 }
 function arrange(args:Record<string,unknown>,done:string){void call('roomArrange',args).then(()=>setNote(done),fail);}
 // Move to seat: the card takes that seat and holds it while the others are sorted round it; a card that held that
 // seat takes this one's.
 function seat(tile:RoomTile,to:number){
  const from=tiles.indexOf(tile);if(from<0||!tiles[to]||from===to&&holds(tile))return;
  arrange({action:'seat',chatId:tile.id,seat:to,from},name(tile)+' holds seat '+(to+1)+'.');
 }
 // Swap for: another chat takes this one's place; this one leaves until it is used again, or is brought back.
 function swap(tile:RoomTile,other:{id:string;app:string;title:string}){
  arrange({action:'swap',chatId:tile.id,other:other.id},(other.app||other.title)+' took '+name(tile)+'\'s place. '+name(tile)+' is back when it is next used.');
 }
 const menuTile=menu?tiles.find(tile=>tile.id===menu.chatId):undefined;
 const tileMenu=((tile:RoomTile|undefined,shownMenu:TileMenu|null):{head:MenuHead;quick:MenuItem[];items:MenuItem[]}|null=>{
  if(!tile||!shownMenu||!room)return null;
  const keeps=!!room.places?.kept.includes(tile.id),mute=!!room.places?.muted.includes(tile.id),reply=shownMenu.reply,act=(run:()=>void)=>()=>{shutMenu();run();};
  const others=(chat:RoomView['spare'][number],back=false):MenuItem=>({label:chat.app||chat.title,hint:chat.app?chat.title:undefined,icon:back?'restart':'swap',action:act(()=>swap(tile,chat))});
  return {
   head:{mark:<LineTile chatId={tile.id} name={name(tile)} apps={apps} size={18}/>,title:name(tile),detail:[tile.app?tile.title:'',tile.ask?'Waiting for you':STAND[tile.stand]].filter(Boolean).join(' · ')},
   quick:[
    tile.stand==='speaking'?{label:'Skip',icon:'skip',key:'P',title:'End its reply. It counts as heard.',action:act(()=>skipReply(tile))}:{label:playWord(tile),icon:tile.again&&!tile.entry?'restart':'play',key:'P',disabled:!room.engine,title:room.engine?undefined:'Install the voice in Voices to hear replies',action:act(()=>play(tile))},
    {label:keeps?'Let it leave its seat':'Keep in the Room',short:'Keep',icon:'pin',key:'K',on:keeps,title:keeps?'Newer chats may take its seat again':'It keeps its seat, however long it is quiet',action:act(()=>arrange({action:'keep',chatId:tile.id,seat:tiles.indexOf(tile)},keeps?name(tile)+' may leave its seat again.':name(tile)+' keeps seat '+(tiles.indexOf(tile)+1)+'.'))},
    {label:mute?'Unmute':'Mute',short:mute?'Unmute':'Mute',icon:'mute',key:'M',on:mute,title:mute?'It speaks by itself again when its hand is up':'Its hand goes up, but it waits until you press it',action:act(()=>arrange({action:'mute',chatId:tile.id},mute?name(tile)+' speaks by itself again.':name(tile)+' is muted. Press it to hear it.'))},
   ],
   items:bands(
    [!!tile.models.length&&{label:'Model',icon:'models',children:modelRows(tile)},
     {label:'Voice',icon:'voice',disabled:!tile.app||!room.voices?.length,title:tile.app?undefined:'This chat has no app, so it speaks in the default voice. Pick that in Voices.',children:[{label:'The voice of every '+tile.app+' chat',icon:'voice',info:true},...(room.voices||[]).map((voice):MenuItem=>({label:voice.name,icon:'voice',checked:voice.name===tile.voice,action:act(()=>void call('roomVoice',{chatId:tile.id,voice:voice.id}).then(()=>setNote('Every '+tile.app+' chat now speaks as '+voice.name+'.'),fail))}))]}],
    [open!==tile.id&&{label:'Open beside the table',icon:'panel',key:'T',action:act(()=>openChat(tile))},
     {label:'Open chat',icon:'popout',key:'O',title:'Its own window',action:act(()=>void call('roomOpenChat',{chatId:tile.id}).catch(fail))},
     {label:'Copy last reply',icon:'copy',key:'C',disabled:!reply?.text,title:reply?(reply.text?undefined:'It has no reply yet'):'Reading its reply…',action:act(()=>void navigator.clipboard.writeText(reply!.text).then(()=>setNote('Copied '+name(tile)+'\'s last reply.'),fail))},
     reply?.links.length===1&&{label:'Preview link in browser',icon:'globe',key:'B',title:reply.links[0],action:act(()=>browse(tile.id,reply.links[0]))},
     !!reply&&reply.links.length>1&&{label:'Preview link in browser',icon:'globe',key:'B',children:reply.links.map((url,index):MenuItem=>({label:url.replace(/^https?:\/\//,''),icon:'globe',key:index<9?String(index+1):undefined,title:url,action:act(()=>browse(tile.id,url))}))}],
    [{label:'Move to seat',icon:'seat',children:[
      {label:'Sorted with the others',icon:'seat',checked:!holds(tile),disabled:!holds(tile),title:holds(tile)?'It gives up its seat and goes where its news puts it':'It goes where its news puts it. Pick a seat for it to hold.',action:act(()=>arrange({action:'free',chatId:tile.id},name(tile)+' is sorted with the others again.'))},
      ...tiles.map((other,index):MenuItem=>({label:'Seat '+(index+1),hint:other.id===tile.id?undefined:name(other),icon:'seat',key:index<9?String(index+1):undefined,checked:other.id===tile.id&&holds(tile),separator:index===0,action:act(()=>seat(tile,index))}))]},
     !!(room.spare?.length||room.removed?.length)&&{label:'Swap for',icon:'swap',children:[...(room.spare||[]).map(chat=>others(chat)),...(room.removed?.length?[{label:'Removed from the Room',icon:'swap',info:true,separator:!!room.spare?.length} as MenuItem,...room.removed.map(chat=>others(chat,true))]:[])]}],
    [{label:'Remove from the Room',icon:'close',key:'Del',danger:true,title:'It leaves the Room until you next use it, or Swap for brings it back. The chat itself is not touched.',action:act(()=>arrange({action:'remove',chatId:tile.id},name(tile)+' left the Room. It is back when it is next used.'))}],
   ),
  };
 })(menuTile,menu);
 // A microphone that talks to one chat (a picture's, or Say more beside the words kept on the bar): pressed and let go
 // as the Talk bar is. The letting go is heard by the window (keys, below): what was pressed may be gone by then.
 const mic=(chatId:string,about:Talk['picture']=null)=>({
  onPointerDown:(event:React.PointerEvent)=>{if(event.button!==0)return;event.preventDefault();event.stopPropagation();try{event.currentTarget.setPointerCapture(event.pointerId);}catch{/* a pointer that cannot be held still talks */}talkPress('pointer',chatId,about);},
  // (The keyboard's Enter on it is a tap.)
  onClick:(event:React.MouseEvent)=>{event.stopPropagation();if(event.detail===0){talkPress('Enter',chatId,about);talkRelease('Enter');}},
 });
 // Approve, under the one open large: the chat is told which picture or page, in one fixed sentence. Once that is
 // sent it leaves its stack, and the next one the reply still has is shown, or the large view closes.
 useEffect(()=>{try{localStorage.setItem('room-approved',JSON.stringify(approved));}catch{/* then it is kept only while this window is open */}},[approved]);
 function approve(named:string){
  const at=large,tile=largeTile;if(!at||!tile||approving.current)return;
  const text='Approved: '+named+'.',rest=largeHrefs.filter(href=>href!==at.href),next=rest.length?rest[largeAt%rest.length]:'';
  approving.current=true;
  void call('roomSend',{id:crypto.randomUUID(),chatId:at.chatId,text}).then(()=>{
   setApproved(held=>[...held,lookKey(at.turnId,at.href)].slice(-300));
   setLarge(held=>held!==at?held:next?{...at,href:next}:null);setError('');setNote('Sent to '+name(tile)+': “'+text+'”');
  },fail).finally(()=>{approving.current=false;});
 }
 // The Talk bar's own menu, on a right-click, as the message box's microphone has: which microphone listens, and in
 // which language. The choice is the app's, the same one the message box uses.
 function openMicMenu(event:React.MouseEvent){
  event.preventDefault();if(talk)return;const x=event.clientX,y=event.clientY;setMenu(null);setSettings(null);setModels(null);setLinks(null);
  void microphones().catch(()=>[] as MediaDeviceInfo[]).then(mics=>setMicMenu({x,y,mics}));
 }
 const micPick=(key:'dictation-mic'|'dictation-language',value:string,said:string)=>()=>{setMicMenu(null);dictationChoice.save(key,value);setError('');setNote(said);};
 const micItems:MenuItem[]=micMenu?[
  {label:'Microphone',icon:'microphone',children:[{label:'System default',icon:'microphone',checked:!micMenu.mics.some(each=>each.deviceId===dictationChoice.mic),action:micPick('dictation-mic','','Talk listens on the system\'s microphone.')},
   ...micMenu.mics.map((each,index):MenuItem=>{const label=each.label||'Microphone '+(index+1);return {label,icon:'microphone',checked:each.deviceId===dictationChoice.mic,separator:index===0,action:micPick('dictation-mic',each.deviceId,'Talk listens on '+label+'.')};})]},
  {label:'Language',icon:'globe',children:Object.entries(DICTATION_LANGUAGES).map(([code,label]):MenuItem=>({label,icon:'globe',checked:code===dictationChoice.language,action:micPick('dictation-language',code,code?'Talk listens for '+label+'.':'Talk listens for the app\'s language.')}))},
 ]:[];

 // Dragging a card (Koan 2026-12-22): dropped between two cards it takes that seat; dropped on a card, that chat is
 // to read the dragged one, and the Talk bar says so until he has said what for.
 function dropped(at:Drag){
  const from=tiles.find(tile=>tile.id===at.id),to=tiles.find(tile=>tile.id===at.over);if(!from||!to||!at.where)return;
  if(at.where==='on'){setAttach({from:from.id,to:to.id});setTarget(to.id);following.current=false;setNote(name(to)+' will read “'+(from.app?from.title:name(from))+'”. Say what for.');return;}
  const stood=tiles.indexOf(from),place=tiles.filter(tile=>tile.id!==from.id).indexOf(to)+(at.where==='after'?1:0);
  if(place===stood&&holds(from))return;
  arrange({action:'seat',chatId:from.id,seat:place,from:stood},name(from)+' holds seat '+(place+1)+'.');
 }
 function dragFrom(event:React.PointerEvent,tile:RoomTile){
  if(event.button!==0||open||talk||unsent||(event.target as HTMLElement).closest('button,a'))return;
  const x0=event.clientX,y0=event.clientY;let live=false;
  const at=(x:number,y:number):Drag=>{
   const card=(document.elementFromPoint(x,y) as HTMLElement|null)?.closest<HTMLElement>('.room-card'),over=card?.dataset.chatId||'';
   if(!card||!over||over===tile.id)return {id:tile.id,x,y,over:'',where:''};
   const edge=card.getBoundingClientRect(),part=(x-edge.left)/edge.width;
   return {id:tile.id,x,y,over,where:part<.24?'before':part>.76?'after':'on'};
  };
  const move=(moving:PointerEvent)=>{if(!live&&Math.hypot(moving.clientX-x0,moving.clientY-y0)<6)return;live=true;setDrag(at(moving.clientX,moving.clientY));};
  const done=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',cancel);setDrag(null);};
  const end=(up:PointerEvent)=>{done();if(!live)return;dragged.current=performance.now();dropped(at(up.clientX,up.clientY));};
  const cancel=()=>done();
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',end);window.addEventListener('pointercancel',cancel);
 }

 // Keys: 1 to 9 press a chat, Space and Ctrl+D are the Talk bar, Enter sends what he is saying or has kept (Shift+Enter
 // keeps it, as Stop does), Esc closes a large picture, throws away what he is saying or has kept, then goes back to
 // the table. lift: the pointer that pressed Talk was let go, wherever it then was. away: the window lost the focus,
 // so a key or pointer held down may never be seen to come up: the hold becomes a tap, which listens on and sends
 // nothing by itself.
 const keys=useRef({down:(_:KeyboardEvent)=>{},up:(_:KeyboardEvent)=>{},lift:()=>{},away:()=>{}});
 keys.current={
  lift:()=>talkRelease('pointer'),away:()=>{letUp();},
  down:event=>{
   if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='d'){event.preventDefault();if(!event.repeat&&picked)talkPress('d',picked.id);return;}
   if(event.ctrlKey||event.metaKey||event.altKey||(event.target as HTMLElement).closest?.('input,textarea,select,.kit-menu'))return;
   if(event.key===' '){event.preventDefault();if(!event.repeat&&picked)talkPress(' ',picked.id);}
   else if(event.key==='Enter'&&(talk||unsent)){if((event.target as HTMLElement).closest?.('button'))return;event.preventDefault();if(event.repeat)return;if(talk)talkEnd(event.shiftKey?'keep':'send');else if(unsent&&!event.shiftKey)deliver.current(unsent);}
   else if(event.key==='Escape'){if(large)setLarge(null);else if(talk)talkCancel();else if(unsent)discard();else if(open)setOpen('');}
   else if(large&&largeAt>=0&&(event.key==='ArrowRight'||event.key==='ArrowLeft')&&largeHrefs.length>1)setLarge({...large,href:largeHrefs[(largeAt+(event.key==='ArrowRight'?1:largeHrefs.length-1))%largeHrefs.length]});
   else if(/^[1-9]$/.test(event.key)&&tiles[Number(event.key)-1])press(tiles[Number(event.key)-1]);
  },
  up:event=>{if(event.key===' ')talkRelease(' ');else if(event.key.toLowerCase()==='d'||event.key==='Control'||event.key==='Meta')talkRelease('d');},
 };
 useEffect(()=>{
  const down=(event:KeyboardEvent)=>keys.current.down(event),up=(event:KeyboardEvent)=>keys.current.up(event),lift=(event:PointerEvent)=>{if(event.type==='pointercancel'||event.button===0)keys.current.lift();},away=()=>keys.current.away();
  window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('pointerup',lift);window.addEventListener('pointercancel',lift);window.addEventListener('blur',away);
  return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('pointerup',lift);window.removeEventListener('pointercancel',lift);window.removeEventListener('blur',away);};
 },[]);

 if(!room)return <p className="room-opening" role={error?'alert':'status'}>{error||'Opening the Room…'}</p>;
 // live: somebody is speaking. stageLive: it is the open chat.
 const live=!!line.speaking,stageLive=!!reading&&reading===line.speaking;
 const stopped=tiles.filter(tile=>tile.ask||tile.stand==='needs').length,news=tiles.filter(tile=>!tile.ask&&(tile.stand==='waiting'||tile.stand==='aside'||tile.stand==='news')).length;
 const summary=[news?news+' with news':'',onFloor?(floorTile?name(floorTile):onFloor.app||onFloor.title)+(live?' speaking':' paused'):'',line.held&&!onFloor?'line held':''].filter(Boolean).join(' · ');
 const rate=RATES[(RATES.indexOf(line.rate)+1)%RATES.length];
 const largeShown=large&&largeAt>=0?shown[lookKey(large.turnId,large.href)]:null;
 // What his words are about when he answers the one open large: its name, and its number among all its reply shows.
 const about=(change:boolean):Talk['picture']=>large&&largeShown?{name:largeShown.name,number:(largeOwn?stageAll:cardAll(largeTile)).indexOf(large.href)+1,url:largeShown.url,page:largeShown.kind==='html',change}:null;
 // A stack: what a reply still has for him to look at, its first on top and its second tilted under it, with the
 // count when there is more than one. A press opens the first large.
 const stack=(size:'card'|'stage'|'side',chatId:string,turnId:string,hrefs:string[],lit=false)=>{
  if(!hrefs.length)return null;
  const see=(event:React.SyntheticEvent)=>{event.stopPropagation();if(!talk)setLarge({chatId,turnId,href:hrefs[0]});};
  return <span role="button" tabIndex={0} className={'room-stack is-'+size+(lit?' is-lit':'')} aria-label={hrefs.length===1?'1 picture or page to look at':hrefs.length+' pictures and pages to look at'} title="Click to see it large"
   onClick={see} onDoubleClick={event=>event.stopPropagation()} onPointerDown={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==='Enter')see(event);}}>
   {hrefs.slice(0,2).reverse().map(href=>{const view=shown[lookKey(turnId,href)];return <span key={href} className="room-leaf">{view?.kind==='image'?<img alt={view.name} src={view.url} draggable={false}/>:view?.kind==='html'?<span className="room-pic-page"><iframe src={view.url} title={view.name} sandbox="allow-scripts" tabIndex={-1} loading="lazy"/></span>:<span className="room-pic-none">Loading…</span>}</span>;})}
   {hrefs.length>1&&<i>{hrefs.length}</i>}
  </span>;
 };
 // The foot's button: Skip while a reply is being read or held part-way (it counts as heard), else Play for the chat
 // picked, when it has a reply to read.
 const footSkip=!!onFloor,footWord=footSkip?'Skip':playWord(picked),canPlay=!!room.engine&&!talk&&!unsent&&!!picked&&(!!picked.entry||!!picked.again||!!picked.head);
 // talking: the chat he talks to, or that his kept words are for.
 // heardBy: the card of that chat, else of the one Talk would talk to.
 const mineTo=talk||unsent?.to,talking=mineTo?.chatId||'',heardBy=mineTo?tiles.find(tile=>tile.id===mineTo.chatId):picked,mine=(talk?words:unsent?.text)||(talk&&dictation.phase==='connecting'?'Connecting…':'…');
 const muted=(tile:RoomTile)=>!!room.places?.muted.includes(tile.id);
 // What a card leads with: what it asks, what it is doing, or how its last reply begins.
 const headline=(tile:RoomTile)=>tile.ask?tile.ask.text:tile.stand==='working'?tile.said?.text||tile.doing||'Working':tile.stand==='needs'?IDLE.needs:tile.head||(tile.stand==='waiting'||tile.stand==='aside'?'It has something to say.':'Nothing from this chat yet.');
 // ...with its web links live (Koan 2027-01-02). The links a head shows by their words go with the head alone.
 const lead=(tile:RoomTile)=><RoomLinks text={headline(tile)} links={!tile.ask&&tile.stand!=='working'&&tile.stand!=='needs'?tile.links:undefined} link={url=>browse(tile.id,url)}/>;
 const footWords=(tile:RoomTile)=>{
  if(talking===tile.id)return !talk?'Not sent yet':ending==='send'?'Sending…':ending?'Finishing…':'Listening to you';
  if(tile.stand==='speaking')return 'Speaking';
  if(line.paused?.chatId===tile.id)return 'Paused';
  if(tile.ask)return 'Waiting for your answer';
  if(tile.stand==='waiting')return muted(tile)?'Muted · press to hear':tile.entry===line.next?'Speaks next':'Hand up';
  if(tile.stand==='aside')return 'Half heard · press to carry on';
  return STAND[tile.stand];
 };
 const mark=(tile:RoomTile)=>talking===tile.id?<Icon name="microphone"/>
  :tile.stand==='speaking'?<LineWave/>
  :tile.ask||tile.stand==='needs'?<span className="room-pill is-ask"><Icon name="question"/>{tile.ask?.since?since(tile.ask.since,now):''}</span>
  :tile.stand==='waiting'?<span className="room-pill"><Icon name="hand"/>{tile.at?since(tile.at,now):''}</span>
  :tile.stand==='aside'?<span className="room-pill"><Icon name="pause"/></span>
  :tile.stand==='news'?<span className="room-pill"><Icon name="hand"/></span>
  :tile.stand==='working'?<><span className="kit-spinner"/>{tile.since&&now-tile.since>=60000?since(tile.since,now):''}</>
  :null;
 const answers=(tile:RoomTile,ask:RoomAsk|undefined,className:string)=>ask?.options.length?<div className={className}>{ask.options.map((option,index)=><Button key={option.value} variant={index?'outline':'primary'} className="room-button room-answer" title={option.label} onClick={event=>{event.stopPropagation();answer(tile,ask,option);}} onDoubleClick={event=>event.stopPropagation()}>{option.label}</Button>)}</div>:null;
 const command=(ask?:RoomAsk)=>ask?.command?<pre className="room-command">{ask.command}{ask.directory?'\nin '+ask.directory:''}</pre>:null;
 const lookOf=(tile:RoomTile)=>'is-'+(talking===tile.id?'talk':tile.stand)+(talking!==tile.id&&tile.stand!=='speaking'?tile.ask||tile.stand==='needs'?' is-ask':tile.stand==='waiting'||tile.stand==='aside'||tile.stand==='news'?' is-hand':'':'');
 const dragTile=drag?tiles.find(tile=>tile.id===drag.id):undefined;
 const attached=attach&&picked&&attach.to===picked.id?tiles.find(tile=>tile.id===attach.from):undefined;
 // The chat the selected one is to read, on the Talk bar: also beside words kept unsent, which go with it.
 const readChip=attached?<span className="room-chip" title={picked?name(picked)+' will read this chat':undefined}><LineTile chatId={attached.id} name={name(attached)} apps={apps} size={18}/><span>{attached.title}</span><button type="button" aria-label="Take it off" title="Take it off" onClick={()=>setAttach(null)}><Icon name="close"/></button></span>:null;
 const subjectWords=!subject?'':talking===subject.id?'You, to':stageLive?'Speaking':reading?'Paused':subject.ask?'Waiting for you'+(subject.ask.since?' · '+since(subject.ask.since,now):''):subject.stand==='waiting'?'Hand up'+(subject.at?' · '+since(subject.at,now):''):subject.stand==='working'&&subject.since?'Working · '+since(subject.since,now):STAND[subject.stand];
 // The open chat says what it asks itself while that is being read: then the box under it holds only the answers.
 const askRead=!!reading&&reading.id.startsWith('ask-'),plan=!reading&&talking!==subject?.id&&subject?.ask?.kind==='plan'?subject.ask.plan||'':'';

 // Large: a picture, or a page a reply shows, live as its chat shows it (Koan 2026-12-19: a page showed only its
 // name), over the stage, or over every card when no chat is open. Under it, his answers about that one: Approve,
 // Ask for changes (the Talk bar listens, and his words go as a request to change it), Talk about it, Next when the
 // reply has more, and Open in browser. A click beside it closes it.
 const largeView=large&&largeShown&&largeTile?<div className={'room-large'+(largeShown.kind==='html'?' is-page':'')} role="dialog" aria-label={largeShown.name} onClick={()=>setLarge(null)}>
  <figure onClick={event=>{if(largeShown.kind==='html')event.stopPropagation();}}>{largeShown.kind==='image'?<img alt={largeShown.name} src={largeShown.url} draggable={false}/>:<iframe src={largeShown.url} title={largeShown.name} sandbox="allow-scripts"/>}<figcaption><b>{name(largeTile)}</b> · {largeShown.name} · {largeAt+1} of {largeHrefs.length}</figcaption></figure>
  <div className="room-large-tools" onClick={event=>event.stopPropagation()}>
   <Button variant="outline" className="room-button room-yes" icon="check" title={'Tell '+name(largeTile)+' this one is approved'} onClick={()=>approve(largeShown.name)}>Approve</Button>
   <Button variant="outline" className="room-button" title="Say what to change: it goes to the chat about this one" onClick={()=>{talkPress('Enter',large.chatId,about(true));talkRelease('Enter');}}>Ask for changes</Button>
   <Button variant="outline" className="room-button" icon="microphone" title="Tap or hold to talk about this one" {...mic(large.chatId,about(false))}>Talk about it</Button>
   {largeHrefs.length>1&&<Button variant="outline" className="room-button" icon="skip" onClick={()=>setLarge({...large,href:largeHrefs[(largeAt+1)%largeHrefs.length]})}>Next</Button>}
   <Button variant="outline" className="room-button" icon="globe" onClick={()=>void call('roomOpenPreview',{turnId:large.turnId,href:large.href}).catch(fail)}>Open in browser</Button>
  </div>
 </div>:null;

 return <section ref={root} className={'room-window'+(drag?' is-dragging':'')} aria-label="The Room">
  <header className="titlebar">{!!subject&&<button type="button" className="room-back" title="Back to every chat (Esc)" onClick={()=>setOpen('')}><Icon name="left"/>Table</button>}<LineWave still={!live}/><span className="room-title">Room</span><small className="room-summary">{!!stopped&&<b>{stopped} waiting on you</b>}{!!stopped&&!!summary&&' · '}{summary||(stopped?'':'Nothing waiting')}</small>
   <div className="window-actions"><button type="button" className="room-more" aria-label="Room settings" aria-haspopup="menu" aria-expanded={!!settings} title="Room settings" onClick={event=>{const edge=event.currentTarget.getBoundingClientRect();setMenu(null);setMicMenu(null);setSettings(settings?null:{x:edge.left,y:edge.bottom+4});}}><Icon name="more"/></button><button aria-label="Minimize" onClick={()=>void call('window',{action:'minimize'}).catch(fail)}>—</button><button aria-label="Close window" onClick={()=>void call('window',{action:'close'}).catch(fail)}>×</button></div>
  </header>
  <div className="room-call">
   {subject&&<section className={'room-stage'+(talking===subject.id?' is-talk':stageLive?' is-speaking':reading?' is-paused':subject.ask?' is-ask':subject.stand==='waiting'||subject.stand==='aside'||subject.stand==='news'?' is-hand':'')+(menu&&menu.chatId===subject.id?' is-menu':'')} aria-live="polite" onContextMenu={event=>{if(talk||(event.target as HTMLElement).closest('a,.room-pic,.room-stack,.room-large'))return;event.preventDefault();openMenu(subject,event.clientX,event.clientY);}}>
    <div className="room-stage-top">
     <LineTile chatId={subject.id} name={name(subject)} apps={apps} size={72}/>
     <div className="room-who"><small>{subjectWords}{(talking===subject.id&&!!talk||stageLive)&&<LineWave/>}</small><h2>{name(subject)}</h2>
      <p>{[subject.app?subject.title:'',subject.voice?subject.voice+' voice':''].filter(Boolean).join(' · ')}</p>
      {talking!==subject.id&&!!subject.models.length&&<button type="button" className="room-model" aria-haspopup="menu" aria-expanded={!!models} title="The model this chat answers with. Click to choose another." onClick={event=>{if(performance.now()-shutAt.current<300)return;const edge=event.currentTarget.getBoundingClientRect();setModels({x:edge.left,y:edge.bottom+4});}}><span>Model</span>{modelSummary(subject)}<Icon name="caret"/></button>}</div>
     {/* The top right corner: the chat's agents at work, each a card as its chat shows them (Koan 2026-12-22), else
        what a working chat is on now, in its chat's words (Thinking · the step), and Preview in browser for the
        reply's links, several of them listed. */}
     {talking!==subject.id&&(!!subject.agents?.length||subject.state==='working'||!!staged?.chatId&&!!stageLinks.length)&&<div className="room-corner">
      {subject.agents?.length?subject.agents.map((agent,index)=><div key={index} className={'room-agent'+(agent.waiting?' is-waiting':'')} title={agent.name+' · '+agent.step}>{agent.waiting?<Icon name="hand"/>:<span className="kit-spinner"/>}<div><b>{agent.name}</b><span>{agent.step}</span></div><time>{since(agent.since,now)}</time></div>)
       :subject.state==='working'&&<span className="room-doing" role="status" title={subject.doing||'Working'}><i aria-hidden="true"/><b>Thinking</b><span>{subject.doing||'Working'}</span></span>}
      {!!staged?.chatId&&!!stageLinks.length&&<Button variant="outline" className="room-button room-browse" icon="globe" aria-haspopup={stageLinks.length>1?'menu':undefined} aria-expanded={stageLinks.length>1?!!links:undefined} title={stageLinks.length===1?stageLinks[0]:stageLinks.length+' links in this reply'} onClick={event=>{if(stageLinks.length===1){browse(staged!.chatId,stageLinks[0]);return;}const edge=event.currentTarget.getBoundingClientRect();setLinks({x:edge.left,y:edge.bottom+4});}}>Preview in browser</Button>}
     </div>}
    </div>
    {talking!==subject.id&&!!subject.asked&&<p className="room-you"><small>You, {since(subject.asked.at,now)==='now'?'just now':since(subject.asked.at,now)+' ago'}</small><RoomLinks text={subject.asked.text} link={url=>browse(subject.id,url)}/></p>}
    {!!update&&!reading&&<p className="room-update" role="status" title={update.text}>{update.text}</p>}
    {talking===subject.id?<div className="room-read room-mine room-fit" data-plain="1"><div>{!!mineTo?.picture&&<span className="room-pic is-chip">{mineTo.picture.page?<span className="room-pic-page"><iframe src={mineTo.picture.url} title={mineTo.picture.name} sandbox="allow-scripts" tabIndex={-1}/></span>:<img alt="" src={mineTo.picture.url} draggable={false}/>}</span>}<b>You{mineTo?.picture?(mineTo.picture.change?', asking for changes to ':', about ')+(mineTo.picture.page?'page ':'picture ')+mineTo.picture.number:''}</b><span className={'room-said'+(talk?' is-live':'')}>{mine}</span></div></div>
    :plan?<div ref={read} className="room-read is-words is-plan"><RoomWords text={plan} pieces={[]} piece={-1} live={false} link={url=>browse(subject.id,url)}/></div>
    :staged?<>
     <div ref={read} className={'room-read room-fit'+(reading?'':' is-kept')+(markdown?' is-words':'')} onScroll={scrolled} onWheel={touched} onPointerDown={touched} onPointerMove={event=>{if(event.buttons)touched();}} onKeyDown={touched}>{markdown?<RoomWords text={markdown} pieces={staged.text} piece={staged.piece} live={stageLive} link={url=>browse(staged.chatId,url)} onRange={range=>{lit.current=range;}}/>:<div className="room-pieces">{staged.text.map((piece,index)=><span key={index} className={index===staged.piece?'on':index<staged.piece?'done':undefined}>{piece}{pictures.map((row,number)=>row.piece===index?<i key={number} className="room-mark"><Icon name="image"/>{number+1}</i>:null)} </span>)}</div>}</div>
     {/* The reply's pictures and pages float as one stack at the stage's lower right, above what it asks and the
         reading bar. It is lit while the voice is at one of them. */}
     {!!stageLooks.length&&!!staged.chatId&&<div className="room-stage-look">{stack('stage',staged.chatId,staged.turnId,stageLooks,stageLive&&pictures.some(row=>row.piece===staged.piece&&stageLooks.includes(row.href)))}</div>}
    </>
    :subject.ask?<div className="room-read room-fit is-asking"><p><RoomLinks text={subject.ask.text} link={url=>browse(subject.id,url)}/></p></div>
    :<div className="room-read is-idle">{IDLE[subject.stand]}</div>}
    {/* What it is stopped on: its words (unless they are the headline above, or being read), the command, the answers. */}
    {talking!==subject.id&&!!subject.ask&&<div className="room-ask">{!askRead&&!!staged&&<p><RoomLinks text={subject.ask.text} link={url=>browse(subject.id,url)}/></p>}{command(subject.ask)}{answers(subject,subject.ask,'room-answers')}{!subject.ask.options.length&&<p className="room-ask-hint">Talk to it here, or answer in its chat.</p>}</div>}
    {!!reading&&talking!==subject.id&&<div className="room-bar"><i style={{width:Math.round((reading.piece+(stageLive?1:0))/reading.text.length*100)+'%'}}/></div>}
    {largeView}
   </section>}
   {!subject&&largeView}
   <div className={'room-cards '+(subject?'is-side':'is-wall')}>{tiles.map((tile,index)=>{
    const mineHere=talking===tile.id,speaks=!mineHere&&line.speaking?.chatId===tile.id?line.speaking:null,ask=tile.ask;
    const agents=tile.state==='quiet'?[]:tile.agents||[],listed=agents.slice(0,ask?2:3),progress=speaks?Math.round((speaks.piece+1)/speaks.text.length*100):0;
    // looks: what its last reply still has for him to look at, as a stack off the card's corner: on the wall in the
    // room under its words (not while its agents are listed there, it speaks or he talks to it), in the side column
    // at the end of its line (the open chat's own is on the stage).
    const looks=cardLooks(tile),view=!!looks.length&&(subject?tile.id!==subject.id:!agents.length&&!mineHere&&!speaks);
    return <div key={tile.id} data-chat-id={tile.id} role="button" tabIndex={0} aria-haspopup="menu" className={'room-card '+lookOf(tile)+(picked?.id===tile.id?' is-picked':'')+(open===tile.id?' is-open':'')+(view?' has-look':'')+(menu?.chatId===tile.id?' is-menu':'')+(drag?.id===tile.id?' is-dragged':'')+(drag?.over===tile.id&&drag.where?' is-drop-'+drag.where:'')} title={subject?PRESS[tile.stand]+'. Right-click for more.':undefined}
     onClick={()=>{if(performance.now()-dragged.current>250)press(tile);}} onDoubleClick={()=>openChat(tile)} onPointerDown={event=>dragFrom(event,tile)} onContextMenu={event=>{event.preventDefault();openMenu(tile,event.clientX,event.clientY);}}
     onKeyDown={event=>{if(event.target!==event.currentTarget)return;if(event.key==='Enter'&&!talk&&!(unsent&&tile.id===picked?.id)){if(unsent)event.stopPropagation();if(event.shiftKey)openChat(tile);else press(tile);}else if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'){event.preventDefault();const edge=event.currentTarget.getBoundingClientRect();openMenu(tile,edge.left+edge.width/2,edge.top+edge.height/2);}}}>
     <div className="room-card-top"><LineTile chatId={tile.id} name={name(tile)} apps={apps} size={38}/><div className="room-card-id"><b>{name(tile)}</b>{!!tile.app&&<span className="room-card-title" title={tile.title}>{tile.title}</span>}</div><div className="room-card-mark">{mark(tile)}</div></div>
     {subject?<p className="room-card-line">{mineHere?mine:speaks?speaks.text[speaks.piece]:lead(tile)}</p>:<>
      {/* The body: its sentence (set as ordinary text or as a quote by fitAll), then what belongs under it: the
          command, its agents, the answers. */}
      <div className="room-card-body">
       {mineHere?<div key="mine" className="room-fit" data-plain="1"><p className={'room-q'+(talk?' is-live':'')}>{mine}</p></div>
       :speaks?<><div key="say" className="room-fit is-say" data-plain={ask?.options.length||ask?.command?'1':undefined}><p className="room-q">{speaks.text.map((piece,at)=><span key={at} className={at===speaks.piece?'on':at<speaks.piece?'done':undefined}>{piece} </span>)}</p></div>{answers(tile,ask,'room-answers')}</>
       :<>
        <div key="head" className="room-fit" data-plain={view||ask?.options.length||ask?.command?'1':undefined}><p className="room-q">{lead(tile)}</p></div>
        {command(ask)}
        {!!agents.length&&<ul className="room-agents">{listed.map((agent,at)=><li key={at} className={agent.waiting?'is-waiting':undefined} title={agent.name+' · '+agent.step}>{agent.waiting?<Icon name="hand"/>:<span className="kit-spinner"/>}<b>{agent.name}</b><span>{agent.step}</span></li>)}{agents.length>listed.length&&<li className="is-more">and {agents.length-listed.length} more {agents.length-listed.length===1?'agent':'agents'}</li>}</ul>}
        {answers(tile,ask,'room-answers')}
        {tile.stand==='working'&&!ask&&!view&&!!tile.asked&&<p className="room-asked">You asked: “<RoomLinks text={tile.asked.text} link={url=>browse(tile.id,url)}/>”</p>}
        {view&&<div className="room-card-look">{stack('card',tile.id,tile.face!.turnId,looks)}</div>}
       </>}
      </div>
      <div className="room-card-foot"><span>{footWords(tile)}</span>{speaks?<span className="room-bar"><i style={{width:progress+'%'}}/></span>:<span className="room-gap"/>}{(!!room.places?.kept.includes(tile.id)||holds(tile)||muted(tile))&&<span className="room-card-pics">{!!room.places?.kept.includes(tile.id)&&<span title="Kept in the Room"><Icon name="pin"/></span>}{holds(tile)&&!room.places?.kept.includes(tile.id)&&<span title="Holds this seat"><Icon name="seat"/></span>}{muted(tile)&&<span title="Muted: it waits until you press it"><Icon name="mute"/></span>}</span>}<kbd>{index+1}</kbd></div>
     </>}
     {view&&!!subject&&stack('side',tile.id,tile.face!.turnId,looks)}
     {drag?.over===tile.id&&drag.where==='on'&&!!dragTile&&<div className="room-drop"><Icon name="attach"/><span>Let {name(tile)} read {dragTile.app?dragTile.title:name(dragTile)}</span><small>Drop it, then say what for</small></div>}
    </div>;
   })}</div>
  </div>
  <footer className="room-foot">
   {/* Playback lives here and nowhere else. Hold the line / Carry on, and Skip while a reply is read / Play when none
       is: each says one of its words, as wide as the longest, so it never moves (Koan 2026-12-19). */}
   <div className="room-tools"><Button variant="outline" className={'room-button room-hold'+(line.held?' is-on':'')} words={HOLD_WORDS} word={line.held?'Carry on':'Hold the line'} onClick={()=>{turned.current=false;void call('lineHold',{on:!line.held}).catch(fail);}}/>
    <Button variant="outline" className="room-button room-play" words={PLAY_WORDS} word={footWord} disabled={!footSkip&&!canPlay} title={footSkip?'End the reply being read. It counts as heard.':canPlay?footWord+': '+name(picked)+'\'s last reply':!room.engine?'Install the voice in Voices to hear replies':'Nothing to play'} onClick={()=>footSkip?void call(onFloor!.chatId?'lineDone':'lineSkip',{chatId:onFloor!.chatId}).catch(fail):picked&&play(picked)}/></div>
   {/* The Talk bar says one thing: who hears him, which is the selected card and no other, and "tap or hold" (Koan
       2026-12-24). A tapped recording has Stop beside it, which keeps his words here unsent: then the bar holds them,
       with Say more, Discard and Send. */}
   {unsent&&!talk?<div className="room-talk is-unsent" role="group" aria-label="What you said, not sent yet" onContextMenu={openMicMenu}>
     <button type="button" className="room-more-words" aria-label="Say more" title="Tap or hold to say more. It is added to these words. Space and Ctrl+D do the same." {...mic(unsent.to.chatId)}><Icon name="microphone"/></button>
     {readChip}<span className="room-talk-to" title={unsent.text}>To <b>{name(heardBy)}</b>: <q>{unsent.text}</q></span><button type="button" title="Throw these words away (Esc)" onClick={discard}>Discard</button><button type="button" title="Send them (Enter)" onClick={()=>deliver.current(unsent)}>Send</button></div>
   :<div className={'room-talk'+(talk?' is-on':'')} role="button" tabIndex={picked?0:-1} aria-disabled={!picked} aria-pressed={!!talk} onContextMenu={openMicMenu}
     title={talk?(held?'Let go to send. Esc cancels.':'Tap to send. Stop keeps your words. Esc cancels.'):'Tap or hold. Right-click for the microphone.'}
     onPointerDown={event=>{if(event.button!==0||!picked||(event.target as HTMLElement).closest('.room-chip,.room-stop'))return;event.preventDefault();try{event.currentTarget.setPointerCapture(event.pointerId);}catch{/* a pointer that cannot be held still talks */}talkPress('pointer',picked.id);}}
     onKeyDown={event=>{if(event.key!=='Enter'||event.target!==event.currentTarget||talk||!picked)return;event.preventDefault();event.stopPropagation();if(event.repeat)return;talkPress('Enter',picked.id);talkRelease('Enter');}}>
     <Icon name="microphone"/>
     {readChip}
     <span className="room-talk-to">{talk?(ending==='send'?'Sending':ending?'Keeping your words':held?'Talking':'Listening'):<>{!picked?'Talk':attached?'Tell ':'Talk to '}{!!picked&&<b>{name(picked)}</b>}</>}{!ending&&<span> · {!talk?'tap or hold':held?'let go to send':'tap to send'}</span>}</span>
     {/* His voice, as the message box draws it, so he sees the microphone hears him. */}
     {!!talk&&!ending&&dictation.phase==='recording'&&<DictationWaves style="bars" level={dictation.level}/>}
     {!!talk&&!held&&!ending&&<button type="button" className="room-stop" title="Stop listening and keep your words here, unsent (Shift+Enter)" onClick={()=>talkEnd('keep')}>Stop</button>}
    </div>}
   <div className="room-tools is-end">{room.engine==='kokoro'&&<Button variant="outline" className="room-button" title="Reading speed" words={RATES.map(each=>({label:each+'× speed'}))} word={line.rate+'× speed'} onClick={()=>void call('lineRate',{rate}).catch(fail)}/>}</div>
  </footer>
  {!!drag&&!!dragTile&&<div className="room-ghost" style={{transform:'translate('+(drag.x+12)+'px,'+(drag.y+12)+'px)'}}><LineTile chatId={dragTile.id} name={name(dragTile)} apps={apps} size={28}/>{name(dragTile)}</div>}
  {(error||dictation.problem||note)&&<p className={'room-note'+(error||dictation.problem?' is-error':'')} role={error||dictation.problem?'alert':'status'}>{error||(dictation.problem?dictation.problem.title+' '+dictation.problem.detail.replace('in the message box','on the Talk bar').replace('to the message box','to the Talk bar'):note)}</p>}
  {models&&subject&&<Menu x={models.x} y={models.y} label={'The model '+name(subject)+' answers with'} items={modelItems} close={shutModels}/>}
  {menu&&tileMenu&&<Menu x={menu.x} y={menu.y} label={'Actions for '+tileMenu.head.title} head={tileMenu.head} quick={tileMenu.quick} items={tileMenu.items} close={shutMenu}/>}
  {links&&staged?.chatId&&stageLinks.length>1&&<Menu x={links.x} y={links.y} label="Links in this reply" items={stageLinks.map((url,index):MenuItem=>({label:url.replace(/^https?:\/\//,''),icon:'globe',key:index<9?String(index+1):undefined,title:url,action:()=>{setLinks(null);browse(staged.chatId,url);}}))} close={()=>setLinks(null)}/>}
  {micMenu&&<Menu x={micMenu.x} y={micMenu.y} above label="The microphone Talk listens on" items={micItems} close={()=>setMicMenu(null)}/>}
  {/* The Room's own settings, behind the title bar's ⋯: each row says what it is and shows a tick when it is on. */}
  {settings&&<Menu x={settings.x} y={settings.y} label="Room settings" close={()=>setSettings(null)} items={[
   {label:'Hands speak by themselves',icon:'voice',checked:line.turns,title:'On: chats with their hand up speak one after another by themselves. Off: each waits until you press it.',action:()=>{setSettings(null);void call('lineTurns',{on:!line.turns}).catch(fail);}},
   {label:'Working chats say their updates',icon:'speaker',checked:room.updates!==false,title:'On: a working chat says its update lines when nobody else is speaking. Off: they are only shown.',action:()=>{setSettings(null);void call('roomReadUpdates',{on:room.updates===false}).catch(fail);}},
   // A chat taken out comes back here without another leaving for it (Koan 2026-12-28: Swap for was the only way).
   ...(room.removed?.length?[{label:'Bring back',icon:'restart',separator:true,title:'Chats you removed from the Room',children:room.removed.map((chat):MenuItem=>({label:chat.app||chat.title,hint:chat.app?chat.title:undefined,icon:'restart',action:()=>{setSettings(null);arrange({action:'return',chatId:chat.id},(chat.app||chat.title)+' is back, and kept in the Room.');}}))} as MenuItem]:[]),
   {label:'Keep on top',icon:'pin',checked:room.onTop,separator:true,title:'The Room stays above your other windows',action:()=>{setSettings(null);void call('roomPin',{on:!room.onTop}).catch(fail);}},
  ]}/>}
  <textarea ref={box} className="room-box" aria-hidden="true" tabIndex={-1} readOnly value={words}/>
 </section>;
}
