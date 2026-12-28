// voices handlers: the saved voices, the Speak replies switch and speaking (Koan 2026-11-15); main.ts spreads them
// into handlers. Installing and the Voices window are in main.ts, which holds their state.
import {autoSpoken,backend,browserPreviews,emit,handlers,holdZyphraKey,inlinePreviews,line,roomWindow,speaker,store,voiceInstall,watchLine,zonosSpeaker} from '../../main';
import {isReplyEngine,isZonosVoice} from '../../reply-engines';
import type {SavedApp} from '../../saved-apps';
import {spokenPictures,spokenPieces,spokenText} from '../../spoken-text';
import {readQuestions} from '../../questions';
import type {Approval,Chat,Turn} from '../../types';
import {RATES} from '../../voice-line';
import {checkVoice,readVoices,speakRequest,voiceForChat} from '../../voices';
import {checkZyphraKey} from '../../zonos-speaker';
import {submitTurn} from '../context';
import {projectFor,workingDirectory} from '../projects';
import {snapshot} from '../snapshot';
import {replyEngine,roomApps,roomLeave,roomQuiet,roomSettings,roomUpdates,roomView,tellQuiet,voiceKey,voicesInstalled,voicesRow,voicesView,zyphraEndpoint} from '../voices';
import {askWords,holdSeat,roomLast,roomSaid,takeOut} from '../../room';

// A chat's last reply as the Room shows it: the newest message that answered with words (a parallel group's answers
// together). turnId is '' when there is none.
function lastReply(chatId:unknown){
  const chat=typeof chatId==='string'?store.all<Chat>('chat').find(row=>row.id===chatId):undefined;
  if(!chat||chat.archived)throw Error('Choose an available chat.');
  return {chat,...roomLast(store.where<Turn>('turn','chatId',chat.id),text=>spokenPieces(text).length>0)};
}
// A chat seated in the Room, by its id: not archived, not a side chat.
function roomChat(chatId:unknown){
  const chat=typeof chatId==='string'?store.all<Chat>('chat').find(row=>row.id===chatId&&!row.archived&&!row.parentChatId):undefined;
  if(!chat)throw Error('Choose a chat in the Room.');return chat;
}
// What a chat is stopped on until the owner answers, as the Room was told it (roomView): its own waiting approval or
// one of its agents'.
function waitingAsk(chatId:string,id:unknown){
  const ask=roomView(snapshot({tools:false})).chats.find(row=>row.id===chatId)?.ask;
  if(!ask||ask.id!==id)throw Error('That is no longer waiting for an answer.');return ask;
}

// A reply joins the app's one voice line (lineJoin, and the Room's own readings). urgent: its chat is stopped until the
// owner answers, so it speaks before those that only have news; only main says so, never a window.
function joinLine({id,key,pieces,voice,chatId,turnId,pictures,label,now,owner}:any,urgent=false){
    if(!replyEngine().engine)throw Error('Install the voice in Voices first.');
    if(typeof id!=='string'||!/^[A-Za-z0-9-]{1,80}$/.test(id)||typeof key!=='string'||!key||key.length>120||!Number.isInteger(owner))throw Error('Invalid speech.');
    const checked=checkVoice(voice),request=speakRequest(pieces,checked);
    // The reply's pictures, each with the piece it comes after; the Room asks for them by the message they belong to.
    const shown=(Array.isArray(pictures)?pictures:[]).slice(0,24).filter(row=>typeof row?.href==='string'&&row.href.length<=600&&Number.isInteger(row.piece)&&row.piece>=0&&row.piece<request.pieces.length).map(row=>({href:row.href as string,piece:row.piece as number}));
    // What the line calls it: its chat and that chat's app, or the label of a voice sample.
    const chat=typeof chatId==='string'&&chatId?store.all<Chat>('chat').find(row=>row.id===chatId):undefined,root=chat?.parentChatId||chat?.id;
    // A chat taken out of the Room is not read aloud, so its reply does not join (Koan 2026-12-28): it used to wait in
    // the line on no card, where it held up the update lines and made a press on any quiet card hold the line. One
    // asked for by hand still plays.
    if(now!==true&&chat&&roomSettings().out.some(row=>row.id===chat.id))return {joined:false};
    if(now!==true){if(autoSpoken.has(id))return {joined:false};autoSpoken.add(id);}
    const app=root?store.all<SavedApp>('saved-app').find(row=>row.chatIds.includes(root))?.name||'':'';
    const title=chat?.title||(typeof label==='string'&&label.trim()?label.trim().slice(0,60):'Voice sample');
    return {joined:line.join({id,chatId:chat?.id||'',turnId:chat&&typeof turnId==='string'&&/^[-a-f0-9]{36}$/.test(turnId)?turnId:'',key,owner,pieces:request.pieces,pictures:chat?shown:[],voice:checked,now:now===true,title,app,at:Date.now(),...(urgent?{urgent:true}:{})})};
}
// The line entry that says what a chat is stopped on: one for each approval, so each is said once.
const askEntry=(id:string)=>'ask-'+[...id].reduce((hash,char)=>(hash*33+char.charCodeAt(0))>>>0,5381).toString(36)+'-'+id.replace(/[^A-Za-z0-9]/g,'').slice(0,12);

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
  lineJoin(args){return joinLine(args);},
  lineEnded({id,finished,owner}){line.ended(String(id),owner,finished===true);},
  lineAt({id,at,owner}){line.at(String(id),owner,at);},
  linePiece({id,piece,owner}){line.progress(String(id),owner,piece);},
  lineRemove({id,owner}){line.remove(String(id),owner);},
  lineHold({on}){line.hold(on===true);},
  lineSkip(){line.skip();},
  // again: from the start (Play again); else a waiting reply from its start and one left half heard from where it was.
  linePlay({id,again,owner}){return {playing:line.play(String(id),owner,again===true)};},
  // hold: the line is held as well, so nobody starts speaking while the owner talks to the chat he turned to.
  lineAway({hold}){line.away(hold===true);},
  // The Room has a chat open: only it speaks by itself, the others wait until it is closed ('').
  lineOnly({chatId}){line.only(chatId?roomChat(chatId).id:'');},
  // Skip on a chat in the Room: whatever of that chat is speaking, half heard or waiting counts as heard.
  lineDone({chatId}){return {done:line.done(String(chatId||''))};},
  // Read in turn is kept with the voices; the reading speed lasts while the app runs.
  lineTurns({on}){if(typeof on!=='boolean')throw Error('Choose on or off.');store.put('settings',{...voicesRow(),readInTurn:on});line.inTurn(on);},
  lineRate({rate}){if(!RATES.includes(rate))throw Error('Choose a reading speed from the list.');line.speed(rate);},
  // The Room (room.ts): the chats it shows, with the apps' icons as it opens; main sends the apps again when they
  // change (roomApps). What it sends goes to the chat as a typed message would.
  roomState(){tellQuiet();return {room:roomView(snapshot({tools:false})),apps:roomApps().apps};},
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
    return joinLine({id:'room-'+crypto.randomUUID(),key:'room:'+turnId,pieces:spokenPieces(text),voice:voiceForChat(voicesView(),chat),chatId:chat.id,turnId,pictures:spokenPictures(text),now:true,owner});
  },
  // A seated chat's reply is done, so its hand goes up (Koan 2026-12-28). Until now only the Speak replies reader put
  // a reply in the line, for a chat open in a window, so every other card went from Working to Quiet with its reply
  // unheard. turnId: the message whose reply the Room saw being written. It joins under the name that reader uses, so
  // whichever of the two comes first reads it, once. live: that reply is still being written, so ask again.
  roomHand({chatId,turnId,owner}){
    if(!replyEngine().engine)return {joined:false};
    const chat=roomChat(chatId),turns=store.where<Turn>('turn','chatId',chat.id),turn=turns.find(row=>row.id===turnId&&!row.parentTurnId&&!row.automatic);
    if(!turn)return {joined:false};
    if(['queued','dispatching','running','waiting','stopping','needs-model'].includes(turn.status))return {joined:false,live:true};
    const {text}=roomLast(turns.filter(row=>row.id===turn.id||turn.jobs?.includes(row.id)),value=>spokenPieces(value).length>0);
    if(!text)return {joined:false};
    return joinLine({id:turn.id,key:'room:'+turn.id,pieces:spokenPieces(text),voice:voiceForChat(voicesView(),chat),chatId:chat.id,turnId:turn.id,pictures:spokenPictures(text),owner});
  },
  // A chat stopped until the owner answers says so in the Room (Koan 2026-12-22: chats put their hand up, those
  // stopped on him first): its question, or what it needs allowed, joins the line ahead of those that only have news.
  // Each approval is said once; a muted chat's waits until it is pressed, like its replies.
  roomAskSay({chatId,id,owner}){
    if(!replyEngine().engine)return {said:false};
    const chat=roomChat(chatId),ask=waitingAsk(chat.id,id),pieces=spokenPieces(askWords(ask));if(!pieces.length)return {said:false};
    return {said:joinLine({id:askEntry(ask.id),key:'room:ask',pieces,voice:voiceForChat(voicesView(),chat),chatId:chat.id,turnId:'',pictures:[],owner},true).joined};
  },
  // It was answered (in its chat, or it expired): what the line still holds of it leaves unread.
  roomAskOver({id}){
    if(typeof id!=='string'||store.all<Approval>('approval').some(row=>row.id===id&&row.status==='pending'))return {gone:false};
    return {gone:line.gone(askEntry(id))};
  },
  // An answer picked on a card (Koan 2026-12-22): the same approval or question its chat shows, answered by the same
  // handlers with the same checks. Only what the Room was shown for that chat, and only one of the answers offered:
  // Allow once or Deny (Always stays in the chat), or one choice of a single question.
  async roomAnswer({chatId,id,value}){
    const chat=roomChat(chatId),ask=waitingAsk(chat.id,id),option=ask.options.find(row=>row.value===value);
    if(!option)throw Error('Choose one of the answers.');
    if(ask.kind==='question')handlers.answer({id:ask.id,answers:Object.fromEntries(readQuestions(store.get<Approval>('approval',ask.id).params).map(question=>[question.qid,option.value]))});
    else{if(option.value!=='once'&&option.value!=='deny')throw Error('Choose one of the answers.');await handlers.approve({id:ask.id,choice:option.value});}
    line.gone(askEntry(ask.id));return {answered:true};
  },
  // The tile menu's seating (Koan 2026-12-19, his pick: V3 of the mockup; room.ts RoomPlaces). mute switches; keep
  // switches too, and a kept card holds the seat it is on (seat); seat puts a card on a seat, which it then holds
  // (from: the seat it stood on, which a card that held the new one takes); free lets it be sorted with the others
  // again; remove takes a chat out until it is used again or brought back, and what of it is in the line counts as
  // heard; swap puts other in chatId's place and takes chatId out the same way; return brings back a chat that was
  // taken out, kept, so it is there however long ago it was used.
  roomArrange({action,chatId,other,seat,from}){
    const known=(id:unknown):id is string=>typeof id==='string'&&store.all<Chat>('chat').some(row=>row.id===id&&!row.archived&&!row.parentChatId);
    const flip=(list:string[],id:string)=>list.includes(id)?list.filter(row=>row!==id):[...list,id],without=(list:string[],...ids:string[])=>list.filter(row=>!ids.includes(row));
    const spot=(value:unknown):value is number=>Number.isInteger(value)&&(value as number)>=0&&(value as number)<60;
    if(!known(chatId))throw Error('Choose a chat in the Room.');
    if(action==='remove'){roomLeave(chatId);emit();return;}
    const places=roomSettings(),loose=places.held.filter(row=>row.id!==chatId);
    if(action==='seat'){if(!spot(seat))throw Error('Choose a seat.');places.held=holdSeat(places.held,chatId,seat,spot(from)?from:-1);}
    else if(action==='free')places.held=loose;
    else if(action==='keep'){const on=!places.kept.includes(chatId);places.kept=flip(places.kept,chatId);places.held=on&&spot(seat)?holdSeat(places.held,chatId,seat):loose;}
    else if(action==='mute')places.muted=flip(places.muted,chatId);
    else if(action==='return'){
      if(!places.out.some(row=>row.id===chatId))throw Error('This chat is in the Room already.');
      places.out=places.out.filter(row=>row.id!==chatId);places.kept=[...without(places.kept,chatId),chatId];
    }
    else if(action==='swap'){
      if(!known(other)||other===chatId)throw Error('Choose another chat.');
      places.out=takeOut(places.out,chatId,Date.now(),other);places.kept=without(places.kept,chatId);
      places.held=places.held.filter(row=>row.id!==other).map(row=>row.id===chatId?{id:other,seat:row.seat}:row);line.done(chatId);
    }
    else throw Error('Choose what to do with the chat.');
    // A seat held for a chat that has gone is free again.
    places.held=places.held.filter(row=>known(row.id));
    store.put('settings',{...voicesRow(),room:places});tellQuiet();emit();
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
    // (now.next, not everyone waiting: a muted chat's reply waits for a press, and is nobody about to speak.)
    if(!turn||roomQuiet().includes(chat.id)||now.speaking||now.paused||now.next||now.held||now.quiet||!now.turns)return {said:false};
    const said=roomSaid([turn],spokenText),pieces=said?spokenPieces(said.text):[];if(!said||!pieces.length)return {said:false};
    const id='upd-'+[...turn.id+said.text].reduce((hash,char)=>(hash*33+char.charCodeAt(0))>>>0,5381).toString(36)+'-'+turn.id.slice(0,8);
    return joinLine({id,key:'room:update',pieces,voice:voiceForChat(voicesView(),chat),chatId:chat.id,turnId:'',pictures:[],owner});
  },
  roomReadUpdates({on}){if(typeof on!=='boolean')throw Error('Choose on or off.');store.put('settings',{...voicesRow(),roomUpdates:on});emit();},
  // read: another chat dropped onto this one in the Room (Koan 2026-12-22), so that this one reads it: what is said
  // goes with a line that names that chat, and this chat reads it with the tool it already has (asking first, as ever).
  async roomSend({id,chatId,text,read}){
    if(typeof id!=='string'||!/^[-a-f0-9]{36}$/.test(id)||typeof chatId!=='string'||typeof text!=='string'||!text.trim())throw Error('Say something to send.');
    const chat=store.all<Chat>('chat').find(row=>row.id===chatId);
    if(!chat||chat.archived||chat.parentChatId)throw Error('Choose an available chat.');
    const other=read?roomChat(read):undefined;if(other?.id===chat.id)throw Error('Choose another chat to read.');
    const app=other?store.all<SavedApp>('saved-app').find(row=>row.chatIds.includes(other.id))?.name||'':'';
    return submitTurn({id,chatId,text:(other?'About the chat "'+other.title.replace(/"/g,'\'')+'"'+(app?' ('+app+')':'')+', which you can read with read_other_chat (chatId '+other.id+'): ':'')+text.trim()});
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
