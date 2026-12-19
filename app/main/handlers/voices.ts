// voices handlers: the saved voices, the Speak replies switch and speaking (Koan 2026-11-15); main.ts spreads them
// into handlers. Installing and the Voices window are in main.ts, which holds their state.
import {autoSpoken,backend,browserPreviews,emit,handlers,holdZyphraKey,inlinePreviews,line,roomWindow,speaker,store,voiceInstall,watchLine,zonosSpeaker} from '../../main';
import {isReplyEngine,isZonosVoice} from '../../reply-engines';
import type {SavedApp} from '../../saved-apps';
import {spokenPictures,spokenPieces,spokenText} from '../../spoken-text';
import type {Chat,Turn} from '../../types';
import {RATES} from '../../voice-line';
import {checkVoice,readVoices,speakRequest,voiceForChat} from '../../voices';
import {checkZyphraKey} from '../../zonos-speaker';
import {submitTurn} from '../context';
import {projectFor,workingDirectory} from '../projects';
import {snapshot} from '../snapshot';
import {replyEngine,roomApps,roomQuiet,roomSettings,roomUpdates,roomView,voiceKey,voicesInstalled,voicesRow,voicesView,zyphraEndpoint} from '../voices';
import {roomSaid} from '../../room';

// A chat's last reply as the Room shows it: the newest message that answered with words (a parallel group's answers
// together). turnId is '' when there is none.
function lastReply(chatId:unknown){
  const chat=typeof chatId==='string'?store.all<Chat>('chat').find(row=>row.id===chatId):undefined;
  if(!chat||chat.archived)throw Error('Choose an available chat.');
  const turns=store.where<Turn>('turn','chatId',chat.id),said=(turn:Turn)=>turn.status==='completed'||turn.status==='partial';
  for(const turn of turns.filter(turn=>!turn.parentTurnId&&!turn.automatic&&!turn.contextSnapshot).sort((a,b)=>b.created-a.created)){
    const text=turn.jobs?.length?turn.jobs.map(id=>turns.find(row=>row.id===id)).filter((job):job is Turn=>!!job&&said(job)&&!!job.text.trim()).map(job=>job.text).join('\n\n'):said(turn)?turn.text:'';
    if(spokenPieces(text).length)return {chat,turnId:turn.id,text};
  }
  return {chat,turnId:'',text:''};
}

export const voicesHandlers:Record<string,(args:any)=>any>={
  voicesState(){return {voices:voicesView()};},
  // A new voice or a change to one; the editor saves as its sliders move.
  voicesSave({voice}){
    const next=checkVoice(voice),{list}=readVoices(voicesRow()),known=list.some(row=>row.id===next.id);
    if(!known&&list.length>=60)throw Error('Sixty voices is the most. Delete one first.');
    store.put('settings',{...voicesRow(),voices:known?list.map(row=>row.id===next.id?next:row):[...list,next]});emit();return next;
  },
  // An app that spoke in the deleted voice goes back to the default.
  voicesRemove({id}){
    const {list,defaultId}=readVoices(voicesRow());
    if(!list.some(row=>row.id===id))throw Error('Choose a voice.');
    if(list.length===1)throw Error('Keep at least one voice.');
    const voices=list.filter(row=>row.id!==id);
    store.transaction(()=>{
      store.put('settings',{...voicesRow(),voices,defaultId:defaultId===id?voices[0].id:defaultId});
      for(const app of store.all<SavedApp>('saved-app'))if(app.voice===id)store.update<SavedApp>('saved-app',app.id,{voice:''});
    });emit();
  },
  voicesDefault({id}){
    const {list}=readVoices(voicesRow());if(!list.some(row=>row.id===id))throw Error('Choose a voice.');
    store.put('settings',{...voicesRow(),voices:list,defaultId:id});emit();
  },
  // Speak replies (the chat bar's switch): once on, every chat's finished reply is read aloud.
  voicesSpeakReplies({on}){if(typeof on!=='boolean')throw Error('Choose on or off.');store.put('settings',{...voicesRow(),speakReplies:on});if(!on)line.clear();emit();},
  voicesInstallCancel(){voiceInstall?.abort();},
  // Reply engines (Koan 2026-11-16): the round mark picks Kokoro or Zonos 3 Mini among those that are set up.
  voicesEngine({engine}){
    if(!isReplyEngine(engine))throw Error('Choose a reply voice from the list.');
    if(!(engine==='kokoro'?voicesInstalled():replyEngine().zonos.connected))throw Error('Set this voice up first.');
    store.put('settings',{...voicesRow(),replyEngine:engine});emit();
  },
  // Zonos 3 Mini is set up by the user's Zyphra key: the key is tried on Zyphra's model list (no sound made, nothing
  // billed), then saved in Credential Manager, and Zonos becomes the voice in use.
  async voicesZonosKey({key}){
    if(typeof key!=='string'||key.trim().length<8||key.trim().length>400||/\s/.test(key.trim()))throw Error('Paste the API key as its page shows it.');
    const value=key.trim();backend.scrubber.register(value);
    await checkZyphraKey(value,zyphraEndpoint());
    await backend.host('save_key',{provider:'zyphra',key:value});holdZyphraKey(value);
    store.put('settings',{...voicesRow(),zyphraKeySaved:true,replyEngine:'zonos'});emit();
  },
  async voicesZonosDisconnect(){
    zonosSpeaker.stop('Zonos was disconnected.');
    await backend.host('delete_key',{provider:'zyphra'});holdZyphraKey('');
    store.put('settings',{...voicesRow(),zyphraKeySaved:false});emit();
  },
  voicesZonosVoice({voice}){
    if(!isZonosVoice(voice))throw Error('Choose a Zonos voice from the list.');
    store.put('settings',{...voicesRow(),zonosVoice:voice});emit();
  },
  // The app's one voice line (voice-line.ts; Koan 2026-12-12). owner is the asking window, set by main. A reply read
  // aloud by the Speak replies switch joins the end of the line under its message's id and is spoken once, however
  // many windows show its chat. now: asked for by hand (Listen, a voice sample), so it takes the floor at once.
  lineState({owner}){return watchLine(owner);},
  lineJoin({id,key,pieces,voice,chatId,turnId,pictures,label,now,owner}){
    if(!replyEngine().engine)throw Error('Install the voice in Voices first.');
    if(typeof id!=='string'||!/^[A-Za-z0-9-]{1,80}$/.test(id)||typeof key!=='string'||!key||key.length>120||!Number.isInteger(owner))throw Error('Invalid speech.');
    const checked=checkVoice(voice),request=speakRequest(pieces,checked);
    // The reply's pictures, each with the piece it comes after; the Room asks for them by the message they belong to.
    const shown=(Array.isArray(pictures)?pictures:[]).slice(0,24).filter(row=>typeof row?.href==='string'&&row.href.length<=600&&Number.isInteger(row.piece)&&row.piece>=0&&row.piece<request.pieces.length).map(row=>({href:row.href as string,piece:row.piece as number}));
    if(now!==true){if(autoSpoken.has(id))return {joined:false};autoSpoken.add(id);}
    // What the line calls it: its chat and that chat's app, or the label of a voice sample.
    const chat=typeof chatId==='string'&&chatId?store.all<Chat>('chat').find(row=>row.id===chatId):undefined,root=chat?.parentChatId||chat?.id;
    const app=root?store.all<SavedApp>('saved-app').find(row=>row.chatIds.includes(root))?.name||'':'';
    const title=chat?.title||(typeof label==='string'&&label.trim()?label.trim().slice(0,60):'Voice sample');
    return {joined:line.join({id,chatId:chat?.id||'',turnId:chat&&typeof turnId==='string'&&/^[-a-f0-9]{36}$/.test(turnId)?turnId:'',key,owner,pieces:request.pieces,pictures:chat?shown:[],voice:checked,now:now===true,title,app})};
  },
  lineEnded({id,finished,owner}){line.ended(String(id),owner,finished===true);},
  lineAt({id,at,owner}){line.at(String(id),owner,at);},
  linePiece({id,piece,owner}){line.progress(String(id),owner,piece);},
  lineRemove({id,owner}){line.remove(String(id),owner);},
  lineHold({on}){line.hold(on===true);},
  lineSkip(){line.skip();},
  // again: from the start (Play again); else a waiting reply from its start and one left half heard from where it was.
  linePlay({id,again,owner}){return {playing:line.play(String(id),owner,again===true)};},
  lineAway(){line.away();},
  // Skip on a chat in the Room: whatever of that chat is speaking, half heard or waiting counts as heard.
  lineDone({chatId}){return {done:line.done(String(chatId||''))};},
  // Read in turn is kept with the voices; the reading speed lasts while the app runs.
  lineTurns({on}){if(typeof on!=='boolean')throw Error('Choose on or off.');store.put('settings',{...voicesRow(),readInTurn:on});line.inTurn(on);},
  lineRate({rate}){if(!RATES.includes(rate))throw Error('Choose a reading speed from the list.');line.speed(rate);},
  // The Room (room.ts): the chats it shows, with the apps' icons as it opens; main sends the apps again when they
  // change (roomApps). What it sends goes to the chat as a typed message would.
  roomState(){return {room:roomView(snapshot({tools:false})),apps:roomApps().apps};},
  // A chat's last reply, for the Room to keep on its stage when nothing of the chat is being read (Koan 2026-12-13):
  // its words in the pieces a voice reads, and its pictures. It comes from the chat itself, so a reply the Room never
  // read is there too.
  // text: the reply as written, so the stage shows it formatted as the chat does (Koan 2026-12-19).
  roomReply({chatId}){
    const {turnId,text}=lastReply(chatId);
    return turnId?{turnId,pieces:spokenPieces(text),pictures:spokenPictures(text),text}:{turnId:'',pieces:[],pictures:[],text:''};
  },
  // Play on a chat in the Room (Koan 2026-12-19): always its last reply, the one on the stage. Play again once read
  // an older reply the line still held, after Skip showed the newer one. In the line, it is played there: waiting, it
  // takes the floor; left half heard, it reads on; heard, it starts over. Never in the line (one the Room never read),
  // it is read now, from its start, in its chat's voice, by the Room.
  roomPlay({chatId,owner}){
    const {chat,turnId,text}=lastReply(chatId);if(!turnId)throw Error('This chat has no reply to play yet.');
    const known=line.entryOf(chat.id,turnId);if(known&&line.play(known,owner))return {joined:true};
    return voicesHandlers.lineJoin({id:'room-'+crypto.randomUUID(),key:'room:'+turnId,pieces:spokenPieces(text),voice:voiceForChat(voicesView(),chat),chatId:chat.id,turnId,pictures:spokenPictures(text),now:true,owner});
  },
  // The tile menu's seating (Koan 2026-12-19, his pick: V3 of the mockup; room.ts RoomPlaces). keep and mute switch;
  // remove takes a chat out until it is brought back, and what of it is in the line counts as heard; swap puts other in
  // chatId's seat and takes chatId out; seats is the seats' order after Move to seat.
  roomArrange({action,chatId,other,seats}){
    const known=(id:unknown):id is string=>typeof id==='string'&&store.all<Chat>('chat').some(row=>row.id===id&&!row.archived&&!row.parentChatId);
    const places=roomSettings(),flip=(list:string[],id:string)=>list.includes(id)?list.filter(row=>row!==id):[...list,id],without=(list:string[],...ids:string[])=>list.filter(row=>!ids.includes(row));
    if(action==='seats'){if(!Array.isArray(seats)||!seats.every(known))throw Error('Choose chats in the Room.');places.seats=seats.slice(0,12);}
    else if(!known(chatId))throw Error('Choose a chat in the Room.');
    else if(action==='keep')places.kept=flip(places.kept,chatId);
    else if(action==='mute')places.muted=flip(places.muted,chatId);
    else if(action==='remove'){places.out=[chatId,...without(places.out,chatId)];places.kept=without(places.kept,chatId);places.invited=without(places.invited,chatId);line.done(chatId);}
    else if(action==='swap'){
      if(!known(other)||other===chatId)throw Error('Choose another chat.');
      places.out=[chatId,...without(places.out,chatId,other)];places.kept=without(places.kept,chatId);places.invited=[other,...without(places.invited,chatId,other)];
      places.seats=places.seats.map(id=>id===chatId?other:id);line.done(chatId);
    }
    else throw Error('Choose what to do with the chat.');
    store.put('settings',{...voicesRow(),room:places});line.mute(roomQuiet());emit();
  },
  // Voice from the tile menu: a chat speaks in its app's voice, so this changes it for every chat in that app.
  roomVoice({chatId,voice}){
    const chat=typeof chatId==='string'?store.all<Chat>('chat').find(row=>row.id===chatId):undefined;if(!chat)throw Error('Choose a chat.');
    const app=store.all<SavedApp>('saved-app').find(row=>row.chatIds.includes(chat.parentChatId||chat.id));
    if(!app)throw Error('This chat has no app, so it speaks in the default voice. Pick that in Voices.');
    if(!readVoices(voicesRow()).list.some(row=>row.id===voice))throw Error('Choose a voice.');
    store.update<SavedApp>('saved-app',app.id,{voice});emit();
  },
  // A link in a reply on the stage, opened as the chat opens one in the browser (Koan 2026-12-19).
  async roomBrowse({chatId,url}){
    if(typeof chatId!=='string'||!store.all<Chat>('chat').some(row=>row.id===chatId))throw Error('Choose a chat.');
    if(typeof url!=='string'||url.length>2000||!/^https?:\/\/\S+$/i.test(url))throw Error('Choose a web link.');
    await browserPreviews.open(chatId,{url});return {opened:true};
  },
  // Open in browser for a page a reply on the stage shows (Koan 2026-12-19), as its chat's Open in browser opens it:
  // only a picture or page that reply itself shows.
  async roomOpenPreview({turnId,href}){
    const turn=typeof turnId==='string'?store.all<Turn>('turn').find(row=>row.id===turnId):undefined;
    const said=turn?[turn,...store.where<Turn>('turn','chatId',turn.chatId).filter(row=>turn.jobs?.includes(row.id))].map(row=>row.text||'').join('\n\n'):'';
    if(!turn||typeof href!=='string'||!spokenPictures(said).some(row=>row.href===href))throw Error('This page is no longer in the chat.');
    await handlers.chatLink({turnId:turn.id,href,external:true});return {opened:true};
  },
  // A working chat's newest update line said in the Room (Koan 2026-12-20: "why not both"). Only with Read updates
  // aloud on, the chat in the Room and not muted, Read in turn on and nothing else read, held or waiting, so it never
  // talks over a reply; each line is said once. The words are read here from the message, not taken from the window.
  roomSay({chatId,turnId,owner}){
    if(!roomUpdates()||!replyEngine().engine)return {said:false};
    const chat=typeof chatId==='string'?store.all<Chat>('chat').find(row=>row.id===chatId&&!row.archived):undefined;if(!chat)throw Error('Choose a chat in the Room.');
    const turn=typeof turnId==='string'?store.where<Turn>('turn','chatId',chat.id).find(row=>row.id===turnId):undefined,now=line.view();
    if(!turn||roomQuiet().includes(chat.id)||now.speaking||now.paused||now.waiting.length||now.held||now.quiet||!now.turns)return {said:false};
    const said=roomSaid([turn],spokenText),pieces=said?spokenPieces(said.text):[];if(!said||!pieces.length)return {said:false};
    const id='upd-'+[...turn.id+said.text].reduce((hash,char)=>(hash*33+char.charCodeAt(0))>>>0,5381).toString(36)+'-'+turn.id.slice(0,8);
    return voicesHandlers.lineJoin({id,key:'room:update',pieces,voice:voiceForChat(voicesView(),chat),chatId:chat.id,turnId:'',pictures:[],owner});
  },
  roomReadUpdates({on}){if(typeof on!=='boolean')throw Error('Choose on or off.');store.put('settings',{...voicesRow(),roomUpdates:on});emit();},
  async roomSend({id,chatId,text}){
    if(typeof id!=='string'||!/^[-a-f0-9]{36}$/.test(id)||typeof chatId!=='string'||typeof text!=='string'||!text.trim())throw Error('Say something to send.');
    const chat=store.all<Chat>('chat').find(row=>row.id===chatId);
    if(!chat||chat.archived||chat.parentChatId)throw Error('Choose an available chat.');
    return submitTurn({id,chatId,text:text.trim()});
  },
  // Keep the Room above the other windows; the choice is kept with the voices.
  roomPin({on}){if(typeof on!=='boolean')throw Error('Choose on or off.');store.put('settings',{...voicesRow(),roomOnTop:on});if(roomWindow&&!roomWindow.isDestroyed())roomWindow.setAlwaysOnTop(on);emit();},
  // A picture of the reply being read, for the Room to show: the same grant a chat gets for a picture in its text.
  async roomPicture({turnId,href}){
    const turn=typeof turnId==='string'?store.all<Turn>('turn').find(row=>row.id===turnId):undefined;
    if(!turn||typeof href!=='string')throw Error('This picture is no longer in the chat.');
    return inlinePreviews.open(turn,workingDirectory(projectFor(store.get<Chat>('chat',turn.chatId))),href);
  },
  // The sound itself, for the window that has the floor (or the Voices editor's plain take). The engine in use
  // speaks: Kokoro on this PC, or Zonos 3 Mini in its chosen voice (a saved voice's blend and speed are Kokoro's; its
  // effects are added either way).
  // rate: the line's reading speed, on top of the voice's own (speakRequest).
  async speakStart({id,pieces,voice,rate,owner}){
    const reply=replyEngine();
    if(!reply.engine)throw Error('Install the voice in Voices first.');
    if(typeof id!=='string'||!/^[A-Za-z0-9-]{1,80}$/.test(id)||!Number.isInteger(owner))throw Error('Invalid speech.');
    const request=speakRequest(pieces,voice,rate);
    if(reply.engine==='zonos'){speaker.release(owner);await zonosSpeaker.speak(id,owner,{pieces:request.pieces,voice:reply.zonos.voice});}
    else{zonosSpeaker.release(owner);await speaker.speak(voiceKey(),id,owner,request);}
    return {started:true};
  },
  speakStop({id,owner}){speaker.cancel(String(id),owner);zonosSpeaker.cancel(String(id),owner);},
};
