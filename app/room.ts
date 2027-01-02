// The Room (Koan 2026-12-12; his pick: version 6 of the mockup, with Lift): one window for every chat's voice. It shows
// the app's one line of voices (voice-line.ts) as a call: the chat that has the floor large, the others as tiles, and a
// Talk button that sends what is said to the chat picked. This file is what the Room is told about the chats and how
// it sets out its tiles; no Electron and no React here.
import {readQuestions} from './questions';
import {chatState,chatUnread,chatUpdated,turnsByChat} from './sidebar';
import type {SavedApp} from './saved-apps';
import {activityInfo} from './tool-words';
import type {Approval,Chat,ToolCall,Turn} from './types';
import type {LineRow,LineView} from './voice-line';

/** A model a chat may answer with, as the Room's model box lists it (Koan 2026-12-15, his pick of the mockup's version
 * 7). on: it answers the chat's next message, picked in its message box or always used. usable: it is connected and
 * not held by a limit. */
export interface RoomModel {id:string;label:string;on:boolean;usable:boolean}
/** A chat as the Room shows it. state: working (a reply is being written), needs (it waits for the owner), or quiet.
 * models: the chips of its message box. picker: who chooses the model when none of them is on; empty when no one
 * picks for the chat, and then the model it stands on is on. */
// doing: what a working chat is on now, for the Room's Thinking pill. said: its newest update line, and turnId the
// message it belongs to.
// What a card shows (Koan 2026-12-22, his pick: version 2 of the Room mockup, the wall of cards). asked: what the
// owner last said to it, and when. since: when the reply being written began. head: how its last reply begins. face:
// that reply's first picture or page, with more: the others it shows, in order (Koan 2027-01-02: the card carries
// them as a stack). agents: its agents at work. ask: what it is stopped on until the owner answers.
// news: it is quiet and holds something he has not read (the list of chats marks it unread). reply: the message
// whose reply it is writing; when that reply is done its hand goes up (roomHand).
export interface RoomChat {id:string;title:string;app:string;voice:string;state:'working'|'needs'|'quiet';models:RoomModel[];picker:string;news?:boolean;reply?:string;doing?:string;said?:{text:string;turnId:string};asked?:{text:string;at:number};since?:number;head?:string;links?:RoomLink[];face?:{turnId:string;href:string;more?:string[]};agents?:RoomAgent[];ask?:RoomAsk}
/** What a reply still has for him to look at (Koan 2027-01-02, his pick: version 1 and 1b of notes/mockups/relevant):
 * its pictures and pages in order, each once, without those he approved. done: the approved, each as lookKey. */
export const lookKey=(turnId:string,href:string)=>turnId+' '+href;
export function roomLooks(turnId:string|undefined,hrefs:string[],done:string[]=[]){
 return turnId?[...new Set(hrefs)].filter(href=>!done.includes(lookKey(turnId,href))):[];
}
/** A web link as plain words show it: the words (a link's text, an address's site, or the address itself) and where
 * it leads. A card's links are those in its head (Koan 2027-01-02: every web address in the Room is a live link). */
export interface RoomLink {text:string;url:string}
const ADDRESS=/https?:\/\/[^\s<>()\]"'`]+/g,WORDY=/[\p{L}\p{N}]/u;
/** Plain words cut where their web links are: each bare address, and each of links (spokenLinks) where its words
 * stand, in their order, each once. An address the words cut short (it ends "…") is left as words. */
export function linkParts(text:string,links:RoomLink[]=[]):(string|RoomLink)[]{
 const parts:(string|RoomLink)[]=[],named=[...links];let at=0;
 const bare=(from:number)=>{
  ADDRESS.lastIndex=from;
  for(let found=ADDRESS.exec(text);found;found=ADDRESS.exec(text)){const url=found[0].replace(/[.,;:!?]+$/,'');if(!found[0].includes('…')&&url.length<=2000)return {at:found.index,text:url,url};}
  return null;
 };
 const name=(from:number)=>{
  while(named.length){
   const want=named[0];
   for(let start=text.indexOf(want.text,from);start>=0;start=text.indexOf(want.text,start+1)){const end=start+want.text.length;if(!(start>0&&WORDY.test(text[start-1]))&&!(end<text.length&&WORDY.test(text[end])))return {at:start,text:want.text,url:want.url};}
   named.shift();
  }
  return null;
 };
 for(;;){
  const address=bare(at),words=name(at),next=address&&(!words||address.at<=words.at)?address:words;
  if(!next)break;
  if(next===words)named.shift();
  if(next.at>at)parts.push(text.slice(at,next.at));
  parts.push({text:next.text,url:next.url});at=next.at+next.text.length;
 }
 if(at<text.length)parts.push(text.slice(at));
 return parts;
}
/** An agent of a chat at work: its name, the step it is on, since when; waiting: it is stopped on an approval. */
export interface RoomAgent {name:string;step:string;since:number;waiting?:boolean}
/** An answer a card offers. value: what main is told (roomAnswer): once or deny for an approval, the choice itself for
 * a question. An answer is always a click: no key allows a command. */
export interface RoomOption {label:string;value:string}
/** What a chat is stopped on until the owner answers: a question, a command to allow, a plan to approve. id: its
 * approval. text: what it asks, in a sentence. command, directory: the command and where it would run. plan: the plan
 * as written. options: the answers a card offers; none when it must be answered in the chat (several questions, or
 * one to be written). since: when its message last moved, which is about when it began to wait. */
export interface RoomAsk {id:string;kind:'question'|'command'|'plan'|'trust'|'screen';text:string;command?:string;directory?:string;plan?:string;options:RoomOption[];since?:number}
const LIVE=['dispatching','running','waiting','stopping'];
const short=(text:unknown,most:number)=>{const flat=String(text||'').replace(/\s+/g,' ').trim();return flat.length>most?flat.slice(0,most-1).replace(/\s+\S*$/,'')+'…':flat;};
/** A waiting approval or question as a card asks it, with the same answers its chat offers (ui.tsx, question.tsx).
 * A question gets buttons when it is one question with choices, one to pick; Always (screen control) stays in the
 * chat. */
export function roomAsk(approval:Pick<Approval,'id'|'method'|'params'>):RoomAsk{
 const {id,method}=approval,params=approval.params||{};
 if(method.startsWith('clarify')){
  const questions=readQuestions(params),first=questions[0],pick=questions.length===1&&!first.multi&&first.choices.length>0&&first.choices.length<=4;
  return {id,kind:'question',text:short(first?.question,400)||'It has a question for you.',options:pick?first.choices.map((choice:string)=>({label:short(choice.replace(/\s*\(Recommended\)\s*$/i,''),60),value:choice})):[]};
 }
 // The words that describe it; a description that is only the command itself is shown as the command.
 const raw=typeof params.command==='string'?params.command.trim():'',told=String(params.description||'').trim(),described=told&&told!==raw?short(told,400):'';
 const command=(raw||(!described&&told?told:'')).slice(0,600)||undefined,directory=typeof params.directory==='string'&&params.directory?params.directory.slice(0,300):undefined;
 if(method==='project-trust')return {id,kind:'trust',text:described||ASKS.trust,directory,options:[{label:'Trust and continue',value:'once'},{label:params.sourceDiscovery?'Skip this operation':'Continue without project settings',value:'deny'}]};
 if(typeof params.plan==='string'&&params.plan.trim())return {id,kind:'plan',text:ASKS.plan,plan:params.plan.slice(0,20000),directory,options:[{label:'Approve plan',value:'once'},{label:'Keep planning',value:'deny'}]};
 if(params.screenApp)return {id,kind:'screen',text:described||ASKS.screen,options:[{label:'Allow for this chat',value:'once'},{label:'No',value:'deny'}]};
 return {id,kind:'command',text:described||ASKS.command,command,directory,options:[{label:'Allow once',value:'once'},{label:'Deny',value:'deny'}]};
}
// What a card says when the approval comes without words of its own.
const ASKS={trust:'This project has settings to review.',plan:'The plan is ready. Approve it, or keep planning?',screen:'It asks to use an app on this PC.',command:'It asks to run a command.'};
/** What the voice says for a chat that is stopped on the owner: the question itself, or what it needs allowed. */
export function askWords(ask:RoomAsk){
 if(ask.kind==='question')return ask.text;
 if(ask.kind==='plan')return 'My plan is ready for you to review.';
 if(ask.kind==='trust')return 'This project has settings for you to review.';
 return 'I need your approval. '+(ask.text===ASKS.command?'I want to run a command.':ask.text===ASKS.screen?'I want to use an app on this PC.':ask.text);
}
/** A chat's last reply (the newest message that answered with words; a parallel group's answers together) among its
 * own messages; turnId '' when there is none. spoken: whether a text has anything a voice would read. */
export function roomLast(turns:Turn[],spoken:(text:string)=>boolean){
 const said=(turn:Turn)=>turn.status==='completed'||turn.status==='partial';
 for(const turn of turns.filter(turn=>!turn.parentTurnId&&!turn.automatic&&!turn.contextSnapshot).sort((a,b)=>b.created-a.created)){
  const text=turn.jobs?.length?turn.jobs.map(id=>turns.find(row=>row.id===id)).filter((job):job is Turn=>!!job&&said(job)&&!!job.text.trim()).map(job=>job.text).join('\n\n'):said(turn)?turn.text:'';
  if(spoken(text))return {turnId:turn.id,text};
 }
 return {turnId:'',text:''};
}
/** What the owner last said to a chat, and when; undefined when nothing yet. */
export function roomAsked(turns:Turn[]){
 const turn=turns.filter(row=>!row.parentTurnId&&!row.automatic&&!row.contextSnapshot&&row.prompt?.trim()).sort((a,b)=>b.created-a.created)[0];
 return turn?{text:short(turn.prompt,200),at:turn.created}:undefined;
}
/** The reply a chat is writing: its own turn at work. A message of his that waits behind that reply, or that the
 * reply read part-way (send-now.ts), is not it, and neither is the turn of one of its agents: taken for the reply,
 * each of them left the card saying "Waiting for model" and counting from nought (Koan 2026-12-28). With no reply
 * of its own at work, the newest turn that is. */
function writing(turns:Turn[]){
 const live=turns.filter(row=>!row.parentTurnId&&LIVE.includes(row.status)).sort((a,b)=>b.created-a.created),read=(row:Turn)=>!row.answeredIn&&row.delivery!=='sent';
 return live.find(row=>!row.automatic&&read(row))||live.find(read)||live[0];
}
/** When the reply a chat is writing began (0 when it writes none). */
export function roomSince(turns:Turn[]){return writing(turns)?.created||0;}
/** The message whose reply a chat is writing ('' when it writes none). */
export function roomWriting(turns:Turn[]){return writing(turns)?.id||'';}
/** A working chat's newest update line (Koan 2026-12-20: the lines written while it works, "Adding the themes now",
 * shown and said in the Room): the last paragraph written so far of the reply being written, as the voice would say
 * it. Undefined when nothing of it is being written or it has written nothing yet. speak: a reply's words as spoken
 * (spoken-text.ts), passed in so this file stays without it. */
export function roomSaid(turns:Turn[],speak:(markdown:string)=>string){
 const turn=writing(turns);if(!turn)return undefined;
 const written=[turn.interimText,turn.text].filter(Boolean).join('\n\n').trim(),last=written.split(/\n\s*\n/).map(part=>speak(part).replace(/\s+/g,' ').trim()).filter(Boolean).at(-1);
 return last?{text:last.length>240?last.slice(0,239).replace(/\s+\S*$/,'')+'…':last,turnId:turn.id}:undefined;
}
/** What a chat is on now (Koan 2026-12-19, the Room's Thinking pill): the newest step of its reply in its chat's
 * words (the one running, else the last one), or what the reply waits for; '' when nothing of it is being written.
 * stepsOf: the tool steps of a message. */
export function roomDoing(turns:Turn[],stepsOf:(turnId:string)=>ToolCall[],approvals:Pick<Approval,'turnId'|'status'|'method'>[]){
 const turn=writing(turns);if(!turn)return '';
 if(turn.status==='stopping')return 'Stopping…';
 const pending=approvals.filter(row=>row.turnId===turn.id&&row.status==='pending');
 if(pending.length)return pending.every(row=>row.method.startsWith('clarify'))?'Waiting for your answer':'Waiting for approval';
 if(turn.status==='dispatching')return turn.preparation||'Preparing reply';
 if(turn.activity==='Compressing context')return turn.activity;
 const steps=[turn.id,...(turn.jobs||[])].flatMap(stepsOf).map(tool=>({tool,...activityInfo(tool)})).filter(step=>!step.internal).sort((a,b)=>(b.tool.started||0)-(a.tool.started||0));
 return (steps.find(step=>step.tool.status==='running')||steps[0])?.words||turn.activity||'Waiting for model';
}
/** A chat's models as its message box shows them: on for the one always used and for those picked. With none of
 * those, on for the model the chat stands on, which answers when no one picks (Chat.standing; a chat a picker picks
 * for has none). */
export function roomModels(chat:Pick<Chat,'pool'|'selectedModels'|'selected'|'lockedModel'|'standing'>,label:(model:string)=>string,usable:(model:string)=>boolean):RoomModel[]{
 const picks=chat.selectedModels||(chat.selected?['deepseek-flash']:[]),pool=chat.pool||[],chosen=(id:string)=>id===chat.lockedModel||picks.includes(id),own=pool.some(chosen)?null:chat.standing;
 return pool.map(id=>({id,label:label(id),on:chosen(id)||id===own,usable:usable(id)}));
}
/** What the model box says: the model that answers, how many when several do, who picks when none is on and a picker
 * picks for the chat, or that no model in it can answer. */
export function modelSummary(chat:Pick<RoomChat,'models'|'picker'>){const on=chat.models.filter(model=>model.on);return on.length===1?on[0].label:on.length?on.length+' models':chat.picker?chat.picker+' picks':'No model';}
/** Picking one model in the Room's box: it alone answers the chat from now on, as if its chip alone were picked in the
 * chat's message box; null hands the choice back to the picker. A chat that always used a model (Always use) always
 * uses the picked one instead, or none. */
export function pickRoomModel(chat:Pick<Chat,'lockedModel'>,model:string|null):Pick<Chat,'selectedModels'|'selected'|'lockedModel'>{
 return {selectedModels:model?[model]:[],selected:model==='deepseek-flash',...(chat.lockedModel&&chat.lockedModel!==model?{lockedModel:model}:{})};
}
/** How the owner has set out the Room from its tile menu (Koan 2026-12-19, his pick: V3 of the mockup). kept: chats
 * that stay in the Room however stale; out: chats taken out, left out (and not read aloud) until they are used again;
 * muted: chats whose replies wait until pressed; held: the cards that hold a seat (one he kept or moved there), while
 * every other card is sorted (roomTiles; Koan 2026-12-28). */
export interface RoomPlaces {kept:string[];out:RoomOut[];muted:string[];held:RoomSeat[]}
/** A chat taken out of the Room, and when. for: the chat Swap for put in its place. */
export interface RoomOut {id:string;at:number;for?:string}
/** A card that holds a seat: the chat, and the seat counted from 0. */
export interface RoomSeat {id:string;seat:number}
export const NO_PLACES:RoomPlaces={kept:[],out:[],muted:[],held:[]};
/** The places as saved, cleaned: each chat once, each seat once. A chat taken out before the time was kept (up to
 * 0.1.66, when it stayed out for good) is no longer out. The order of seats saved before the cards were sorted is
 * not read. */
export function roomPlaces(value:any):RoomPlaces{
 const chatId=(id:unknown):id is string=>typeof id==='string'&&id.length>0&&id.length<=80,ids=(list:unknown)=>Array.isArray(list)?[...new Set(list.filter(chatId))].slice(0,60):[];
 const out=new Map<string,RoomOut>(),held:RoomSeat[]=[];
 for(const row of Array.isArray(value?.out)?value.out:[])if(chatId(row?.id)&&Number.isFinite(row.at)&&!out.has(row.id))out.set(row.id,{id:row.id,at:row.at,...(chatId(row.for)?{for:row.for}:{})});
 for(const row of Array.isArray(value?.held)?value.held:[])if(chatId(row?.id)&&Number.isInteger(row.seat)&&row.seat>=0&&row.seat<60&&!held.some(own=>own.id===row.id||own.seat===row.seat))held.push({id:row.id,seat:row.seat});
 return {kept:ids(value?.kept),out:[...out.values()].slice(0,60),muted:ids(value?.muted),held};
}
/** A card takes a seat and holds it. from: the seat it stood on. A card that held the seat it takes goes to that
 * one, so the two change seats. */
export function holdSeat(held:RoomSeat[],id:string,seat:number,from=-1):RoomSeat[]{
 const there=held.find(row=>row.seat===seat&&row.id!==id),rest=held.filter(row=>row.id!==id&&row!==there);
 return [...rest,{id,seat},...(there&&from>=0&&from!==seat&&!rest.some(row=>row.seat===from)?[{id:there.id,seat:from}]:[])];
}
/** The chats still out: one used since it was taken out (a message started in it, from any window) is back by itself,
 * since the Room always shows the latest chats, and one archived or deleted meanwhile is forgotten. chatOf: a chat by
 * its id; turns: those chats' turns. A chat is used when the list of chats would move it to the top (chatUpdated). */
export function stillOut(out:RoomOut[],chatOf:(chatId:string)=>Chat|undefined,turns:Turn[]):RoomOut[]{
 const byChat=turnsByChat(turns.filter(turn=>!turn.contextSnapshot));
 return out.filter(row=>{const chat=chatOf(row.id);return !!chat&&!chat.archived&&chatUpdated(chat,byChat)<=row.at;});
}
/** Takes a chat out at a moment; other: the chat put in its place, which is then no longer out itself. A chat that
 * stood in for another hands that place on to the one that replaces it. */
export function takeOut(out:RoomOut[],chatId:string,at:number,other?:string):RoomOut[]{
 const rest=out.filter(row=>row.id!==chatId&&row.id!==other).map(({for:stand,...row}):RoomOut=>{const next=stand===chatId?other:stand;return next?{...row,for:next}:row;});
 return [{id:chatId,at,...(other?{for:other}:{})},...rest];
}
/** engine: what reads replies aloud ('' when nothing is set up); listening: whether dictation is set up; onTop: the
 * Room is kept above the other windows. spare: recent chats not in the Room, for Swap for; removed: those taken out;
 * voices: the saved voices, for a chat's Voice menu. updates: a working chat's update lines are read aloud. */
export interface RoomView {chats:RoomChat[];engine:string;listening:boolean;onTop:boolean;updates?:boolean;places:RoomPlaces;spare:RoomChat[];removed:RoomChat[];voices:{id:string;name:string}[]}
export const ROOM_TILES=8;

/** When something last happened in a chat: a message started in it or a reply ended (the list of chats goes by the
 * first alone, so a chat whose long reply had just ended stood behind every chat written to since). */
export function roomActive(chat:Chat,own:Turn[]){let at=chat.updated||chat.created||0;for(const turn of own)at=Math.max(at,turn.created||0,turn.finished||0);return at;}
/** The chats the Room is offered (Koan 2026-12-28): every chat at work or stopped on him, then the ones something
 * last happened in, eight in all with those kept, in that order. A message that only waits its turn (held after a
 * restart, or for a limit) is not work. The chats the list of chats never shows are left out (archived ones, a
 * parallel model's own, and a side chat until it is kept as a chat), and so are those out. A chat swapped in stands
 * where the one it replaced would, so it goes when newer chats come. voiceOf: the name of the voice a chat is read
 * in. modelsOf: its models and who picks among them. */
export function roomChats(chats:Chat[],turns:Turn[],apps:Pick<SavedApp,'name'|'chatIds'>[],voiceOf:(chat:Chat)=>string,limit=ROOM_TILES,modelsOf:(chat:Chat)=>Pick<RoomChat,'models'|'picker'>=()=>({models:[],picker:''}),places:RoomPlaces=NO_PLACES):RoomChat[]{
 const byChat=turnsByChat(turns),out=new Map(places.out.map(row=>[row.id,row]));
 const rows=chats.filter(chat=>!chat.archived&&!chat.parentChatId&&!chat.sideSourceId).map(chat=>{const own=byChat.get(chat.id)||[];return {chat,busy:own.some(turn=>LIVE.includes(turn.status)||turn.status==='needs-model'),at:roomActive(chat,own)};}).sort((a,b)=>Number(b.busy)-Number(a.busy)||b.at-a.at);
 const live=rows.map(row=>row.chat),busy=new Set(rows.filter(row=>row.busy).map(row=>row.chat.id)),seated=(id?:string)=>live.filter(chat=>chat.id===id&&!out.has(chat.id));
 const latest=[...new Set(live.flatMap(chat=>seated(out.has(chat.id)?out.get(chat.id)!.for:chat.id)))];
 const offered=new Set([...new Set([...places.kept.flatMap(seated),...latest])].slice(0,limit));
 return latest.filter(chat=>offered.has(chat)||busy.has(chat.id)).map(chat=>{
  const told=chatState(chat,byChat),state=told==='Needs input'?'needs':told==='Working'?'working':'quiet';
  return {id:chat.id,title:chat.title,app:apps.find(app=>app.chatIds.includes(chat.id))?.name||'',voice:voiceOf(chat),state,...(state==='quiet'&&chatUnread(chat,byChat)?{news:true}:{}),...modelsOf(chat)};
 });
}

/** A tile: a chat, and where it stands in the line of voices. aside: its reply was left half heard and waits for the
 * chat to be pressed. order: its place among those waiting (1 is next). entry: the reply a press reads on (waiting or
 * aside). again: the reply Play again reads from its start (the one speaking, half heard or heard). at: when the
 * reply that waits joined the line (0 when none waits, or it is not known). */
// news: with no voice set up nothing joins the line, so a quiet chat he has not read stands as having news.
export interface RoomTile extends RoomChat {stand:'speaking'|'waiting'|'aside'|'heard'|'working'|'needs'|'news'|'quiet';order:number;entry:string;again:string;at:number}
// Where a card stands on the wall: stopped on him, speaking, hand up, half heard or unread, working, the rest.
const RANK:Record<RoomTile['stand'],number>={needs:0,speaking:1,waiting:2,aside:3,news:3,working:4,heard:5,quiet:5};
/** The Room's tiles: the chats it is offered, always, and a tile more for each older chat in the line of voices, so a
 * reply left half heard never takes a newer chat's seat. They are sorted as they change (Koan 2026-12-28: what waits
 * to be heard stands first): the chats stopped on him, the longest first; the
 * one speaking; the hands up, in the line's order; those half heard; those at work; then the rest, the one something
 * last happened in first. A card he kept or moved holds its seat (places.held), and the others go round it. */
export function roomTiles(room:RoomView,line:LineView):RoomTile[]{
 const known=new Map(room.chats.map(chat=>[chat.id,chat]));
 // A chat taken out of the Room stays out even while a reply of its own waits in the line.
 const inLine:LineRow[]=[...(line.speaking?[line.speaking]:[]),...line.waiting,...line.aside].filter(row=>!room.places?.out.some(away=>away.id===row.chatId));
 for(const row of [...inLine,...line.heard])if(row.chatId&&!known.has(row.chatId))known.set(row.chatId,{id:row.chatId,title:row.title,app:row.app,voice:'',state:'quiet',models:[],picker:''});
 const tile=(chat:RoomChat):RoomTile=>{
  const waiting=line.waiting.findIndex(row=>row.chatId===chat.id),aside=line.aside.find(row=>row.chatId===chat.id),heard=line.heard.find(row=>row.chatId===chat.id),again=aside?.id||heard?.id||'';
  if(line.speaking?.chatId===chat.id)return {...chat,stand:'speaking',order:0,entry:'',again:line.speaking.id,at:0};
  if(waiting>=0)return {...chat,stand:'waiting',order:waiting+1,entry:line.waiting[waiting].id,again,at:line.waiting[waiting].at||0};
  if(aside)return {...chat,stand:'aside',order:0,entry:aside.id,again,at:aside.at||0};
  if(chat.state!=='quiet')return {...chat,stand:chat.state,order:0,entry:'',again,at:0};
  return {...chat,stand:heard?'heard':chat.news&&!room.engine?'news':'quiet',order:0,entry:'',again,at:0};
 };
 // Who must be shown: the chats offered, then the others in the line.
 const wanted=[...new Set([...room.chats.map(chat=>chat.id),...inLine.map(row=>row.chatId).filter(id=>known.has(id))])];
 const tiles=wanted.map(id=>tile(known.get(id)!)),place=new Map(wanted.map((id,index)=>[id,index]));
 const rank=(own:RoomTile)=>own.ask?0:RANK[own.stand],within=(own:RoomTile)=>rank(own)===0?own.ask?.since||0:own.stand==='waiting'?own.order:0;
 const fixed=(room.places?.held||[]).filter(row=>place.has(row.id)).sort((a,b)=>a.seat-b.seat);
 const seats=tiles.filter(own=>!fixed.some(row=>row.id===own.id)).sort((a,b)=>rank(a)-rank(b)||within(a)-within(b)||place.get(a.id)!-place.get(b.id)!);
 for(const row of fixed)seats.splice(Math.min(row.seat,seats.length),0,tiles[place.get(row.id)!]);
 return seats;
}
