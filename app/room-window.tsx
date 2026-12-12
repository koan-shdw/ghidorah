// The Room's window (Koan 2026-12-12; his pick: version 6 of the mockup, with Lift, the Talk button in the Send arrow's
// colour). Every chat's voice in one place: the chat that has the floor is large and its reply lights up piece by
// piece; the others are tiles, numbered in the order they will be read. Hold Talk (or Space) and what is said goes to
// the chat picked, shown where its reply was. A reply's pictures wait under its words: one under the pointer lifts, a
// click shows it large, and its own microphone sends what is said about that picture. The line itself is main's
// (voice-line.ts); this window shows it and steers it.
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useDictation} from './dictation';
import {Icon,Switch} from './kit';
import {roomTiles,type RoomTile,type RoomView} from './room';
import type {SavedApp} from './saved-apps';
import {speaker} from './speaker';
import {RATES,type LinePicture,type LineSpoken} from './voice-line';
import {LineTile,LineWave,useLine} from './voice-line-ui';
import './room.css';

const api=window.desktop;
type Apps=Pick<SavedApp,'name'|'icon'|'chatIds'>[];
type Shown={url:string;name:string;kind:'image'|'html'};
type Talk={chatId:string;picture:{name:string;number:number;url:string}|null};
const failure=(error:unknown)=>String(error).replace(/^Error: /,'').replace(/^Error invoking remote method 'app': (?:Error: )?/,'');
const call=(method:string,args?:any)=>api.invoke(method,args);
const STAND:Record<RoomTile['stand'],string>={speaking:'Speaking',waiting:'Waiting',aside:'Half heard',heard:'Heard',working:'Working',needs:'Needs you',quiet:'Quiet'};
const IDLE:Record<RoomTile['stand'],string>={speaking:'Its reply is being read.',waiting:'Its reply is waiting. Press it to hear it now.',aside:'You left its reply part-way through. Press it to carry on from there.',heard:'You have heard its last reply.',working:'Writing its reply. It joins the line when it is done.',needs:'It is waiting for you. Answer in its chat, or hold Talk and say it.',quiet:'Nothing new from this chat.'};
const PRESS:Record<RoomTile['stand'],string>={speaking:'Speaking now',waiting:'Hear it now',aside:'Carry on from where you left it',heard:'Pick it to talk to it',working:'Pick it to talk to it',needs:'Pick it to talk to it',quiet:'Pick it to talk to it'};

export function RoomWindow(){
 const line=useLine();
 const [room,setRoom]=useState<RoomView|null>(null),[apps,setApps]=useState<Apps>([]),[note,setNote]=useState(''),[error,setError]=useState('');
 const [target,setTarget]=useState(''),[talk,setTalk]=useState<Talk|null>(null),[words,setWords]=useState(''),[large,setLarge]=useState<string|null>(null);
 const [shown,setShown]=useState<Record<string,Shown|null>>({});
 const seats=useRef<string[]>([]),spoken=useRef(''),box=useRef<HTMLTextAreaElement>(null),asked=useRef(new Set<string>());
 const fail=(problem:unknown)=>setError(failure(problem));
 spoken.current=words;

 useEffect(()=>{
  document.documentElement.dataset.theme=localStorage.getItem('theme')||'dark';document.title='Room';
  // A reply whose own window has gone is read here, so this window listens for the floor too.
  const quiet=speaker.onHush(()=>{});
  void call('roomState').then(state=>{setRoom(state.room);setApps(state.apps||[]);}).catch(fail);
  const stop=api.subscribe(next=>{if(next.room)setRoom(next.room);});
  return()=>{stop();quiet();speaker.stop();};
 },[]);
 useEffect(()=>{if(!note)return;const timer=setTimeout(()=>setNote(''),3600);return()=>clearTimeout(timer);},[note]);

 const tiles=useMemo(()=>room?roomTiles(room,line,seats.current):[],[room,line]);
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

 // The pictures of the reply on the floor: each is asked for once, by the message it belongs to.
 const pictures:LinePicture[]=reading?.shown||[];
 useEffect(()=>{
  if(!reading?.turnId)return;
  for(const picture of pictures){
   const key=reading.turnId+' '+picture.href;if(asked.current.has(key))continue;asked.current.add(key);
   void call('roomPicture',{turnId:reading.turnId,href:picture.href}).then((value:Shown)=>setShown(held=>({...held,[key]:value})),()=>setShown(held=>({...held,[key]:null})));
  }
 },[reading?.id,pictures.length]);
 const picture=(index:number)=>reading?shown[reading.turnId+' '+pictures[index]?.href]:undefined;
 useEffect(()=>{setLarge(null);},[reading?.id]);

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
 function playAgain(tile:RoomTile){if(talk||!tile.again)return;setError('');setTarget(tile.id);following.current=true;void call('linePlay',{id:tile.again,again:true}).catch(fail);}
 const hold=(chatId:string,about:Talk['picture']=null)=>({
  onPointerDown:(event:React.PointerEvent)=>{if(event.button!==0)return;event.preventDefault();event.stopPropagation();try{event.currentTarget.setPointerCapture(event.pointerId);}catch{/* a pointer that cannot be held still talks */}talkStart(chatId,about);},
  onPointerUp:(event:React.PointerEvent)=>{if(event.button===0)talkEnd();},onPointerCancel:()=>talkCancel(),onClick:(event:React.MouseEvent)=>event.stopPropagation(),
 });

 // Keys, as on the tiles: 1 to 6 press a chat, Space is the Talk button, Esc closes a large picture or cancels.
 const keys=useRef({down:(_:KeyboardEvent)=>{},up:(_:KeyboardEvent)=>{}});
 keys.current={
  down:event=>{
   if(event.ctrlKey||event.metaKey||event.altKey||(event.target as HTMLElement).closest?.('input,textarea,select'))return;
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

 return <section className="room-window" aria-label="The Room">
  <header className="titlebar"><LineWave still={!live}/><span className="room-title">Room</span><small className="room-summary">{summary}</small>
   <div className="window-actions"><Switch checked={line.turns} ariaLabel="Read in turn" title="On: replies are read one after another by themselves. Off: a reply waits until you press its chat." label="Read in turn" onChange={on=>void call('lineTurns',{on}).catch(fail)}/><button className="room-pin" aria-label="Keep on top" aria-pressed={room.onTop} title={room.onTop?'The Room stays above your other windows. Click to let it go behind them.':'Keep the Room above your other windows'} onClick={()=>void call('roomPin',{on:!room.onTop}).catch(fail)}><Icon name="pin"/></button><button aria-label="Minimize" onClick={()=>void call('window',{action:'minimize'}).catch(fail)}>—</button><button aria-label="Close window" onClick={()=>void call('window',{action:'close'}).catch(fail)}>×</button></div>
  </header>
  <div className="room-call">
   <section className={'room-stage'+(talk?' is-talk':stageLive?' is-speaking':reading?' is-paused':'')} aria-live="polite">
    <div className="room-stage-top">
     <LineTile chatId={subject?.id||''} name={name(subject)} apps={apps} size={84}/>
     <div className="room-who"><small>{talk?'You, to':stageLive?'Speaking':reading?'Paused':subject?STAND[subject.stand]:''}{(talk||stageLive)&&<LineWave/>}</small><h2>{name(subject)||'No chats yet'}</h2>
      <p>{[subject?.app?subject.title:'',subject?.voice?subject.voice+' voice':'',!talk&&pictures.length?pictures.length+(pictures.length===1?' picture':' pictures'):''].filter(Boolean).join(' · ')}</p></div>
    </div>
    {talk?<div className="room-read room-mine"><div>{talk.picture&&<span className="room-pic is-chip"><img alt="" src={talk.picture.url} draggable={false}/></span>}<b>You{talk.picture?', about picture '+talk.picture.number:''}</b><span className="room-said">{words||(dictation.phase==='connecting'?'Connecting…':'…')}</span></div></div>
    :reading?<>
     <div className="room-read">{reading.text.map((piece,index)=><span key={index} className={index===reading.piece?'on':index<reading.piece?'done':undefined}>{piece}{pictures.map((row,number)=>row.piece===index?<i key={number} className="room-mark"><Icon name="image"/>{number+1}</i>:null)} </span>)}</div>
     {!!pictures.length&&<div className="room-pics">{pictures.map((row,number)=>{
      const view=picture(number),title=view?.name||'Picture '+(number+1);
      return <span key={row.href+number} role="button" tabIndex={0} className={'room-pic'+(row.piece===reading.piece&&stageLive?' is-lit':'')} title="Click to see it large" onClick={()=>view&&setLarge(row.href)} onKeyDown={event=>{if(event.key==='Enter'&&view)setLarge(row.href);}}>
       {view?.kind==='image'?<img alt={title} src={view.url} draggable={false}/>:<span className="room-pic-none">{view===null?'This picture could not be shown':view?title:'Loading…'}</span>}
       <em>{number+1}</em><small>{title}</small>
       {view?.kind==='image'&&reading.chatId&&<span className="room-pic-mic" role="button" aria-label={'Hold to talk about picture '+(number+1)} title="Hold to talk about this picture" {...hold(reading.chatId,{name:title,number:number+1,url:view.url})}><Icon name="microphone"/></span>}
      </span>;
     })}</div>}
    </>
    :<div className="room-read is-idle">{subject?IDLE[subject.stand]:'Open a chat and it will appear here.'}</div>}
    <div className="room-bar"><i style={{width:talk||!reading?0:Math.round((reading.piece+(stageLive?1:0))/reading.text.length*100)+'%'}}/></div>
    <div className="room-times"><span>{talk?'Let go to send. Esc cancels.':reading?'Part '+(reading.piece+1)+' of '+reading.text.length:''}</span>
     <span>{!room.engine?'Install the voice in Voices to hear replies':!talk&&subject?.again?<button type="button" className="room-again" title="Read its last reply from the start" onClick={()=>playAgain(subject)}><Icon name="restart"/>Play again</button>:null}</span></div>
    {large&&largeShown?.kind==='image'&&<div className="room-large" role="dialog" aria-label={largeShown.name} onClick={()=>setLarge(null)}>
     <figure><img alt={largeShown.name} src={largeShown.url} draggable={false}/><figcaption><b>{name(readingTile)}</b> · {largeShown.name} · {openLarge+1} of {pictures.length}</figcaption></figure>
     {pictures.length>1&&<button type="button" className="room-button" onClick={event=>{event.stopPropagation();setLarge(pictures[(openLarge+1)%pictures.length].href);}}><Icon name="skip"/>Next picture</button>}
    </div>}
   </section>
   <div className="room-strip">{tiles.map((tile,index)=>{
    const talking=talk?.chatId===tile.id,found=count(tile);
    return <div key={tile.id} data-chat-id={tile.id} role="button" tabIndex={0} className={'room-card is-'+(talking?'talk':tile.stand)+(picked?.id===tile.id?' is-picked':'')} title={PRESS[tile.stand]} onClick={()=>press(tile)} onKeyDown={event=>{if(event.key==='Enter')press(tile);}}>
     <kbd>{index+1}</kbd>
     {talking?null:tile.stand==='speaking'?<span className="room-badge is-live"><LineWave/></span>:tile.stand==='waiting'?<span className="room-badge is-order">{tile.order}</span>:tile.stand==='aside'?<span className="room-badge is-aside"><Icon name="pause"/></span>:tile.stand==='working'?<span className="room-badge"><span className="kit-spinner"/></span>:tile.stand==='needs'?<span className="room-badge is-needs">!</span>:tile.stand==='heard'?<span className="room-badge is-heard"><Icon name="check"/></span>:null}
     <LineTile chatId={tile.id} name={name(tile)} apps={apps} size={40}/>
     <b>{name(tile)}</b><small>{talking?'Listening to you':STAND[tile.stand]}</small>
     {!!found&&<span className="room-card-pics" title={found+(found===1?' picture':' pictures')+' in this reply'}><Icon name="image"/>{found}</span>}
     <span className="room-card-mic" role="button" aria-label={'Hold to talk to '+name(tile)} title={'Hold to talk to '+name(tile)} {...hold(tile.id)}><Icon name="microphone"/></span>
    </div>;
   })}</div>
  </div>
  <footer className="room-foot">
   <div className="room-tools"><button type="button" className="room-button is-fixed" onClick={()=>void call('lineHold',{on:!line.held}).catch(fail)}><Icon name={line.held?'play':'pause'}/>{line.held?'Carry on':'Hold the line'}</button><button type="button" className="room-button" disabled={!live} onClick={()=>void call('lineSkip').catch(fail)}><Icon name="skip"/>Skip</button></div>
   <button type="button" className={'room-talk'+(talk?' is-on':'')} disabled={!picked} aria-pressed={!!talk} {...(picked?hold(picked.id):{})}><Icon name="microphone"/><span>{talk?'Talking to '+name(subject):picked?'Hold to talk to '+name(picked):'Hold to talk'}</span><kbd>Space</kbd></button>
   <div className="room-tools is-end">{room.engine==='kokoro'&&<button type="button" className="room-button is-speed" title="Reading speed" onClick={()=>void call('lineRate',{rate}).catch(fail)}>{line.rate}× speed</button>}<button type="button" className="room-button" disabled={!subject} onClick={()=>subject&&void call('roomOpenChat',{chatId:subject.id}).catch(fail)}><Icon name="popout"/>Open chat</button></div>
  </footer>
  {(error||dictation.problem||note)&&<p className={'room-note'+(error||dictation.problem?' is-error':'')} role={error||dictation.problem?'alert':'status'}>{error||(dictation.problem?dictation.problem.title+' '+dictation.problem.detail:note)}</p>}
  <textarea ref={box} className="room-box" aria-hidden="true" tabIndex={-1} readOnly value={words}/>
 </section>;
}
