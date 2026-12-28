// One voice for the whole app (Koan 2026-12-12): replies read aloud wait in one line, across every window, so two
// windows never talk at once and no reply is dropped. One entry has the floor; the rest wait in order. The window
// that asked plays its own entry when main gives it the floor. Recording, or Hold the line, takes the floor back: the
// entry returns to the front and carries on later from the piece it was stopped in. Turning to another chat (the
// Room) sets the speaker aside instead: it keeps its place and waits there until its chat is pressed again. No
// Electron in this file.
/** A picture in a reply (a `::preview` line): what it points at, and the piece of the reply it comes with. */
export interface LinePicture {href:string;piece:number}
// turnId: the message the reply answers, for its pictures. stopped: the floor was taken back from it part-way (it
// stays set while the reply carries on, until it has been heard). urgent: its chat is stopped until the owner answers
// (a question, an approval), so it speaks before those that only have news. at: when it joined, for how long it has
// waited.
export interface LineEntry {id:string;chatId:string;turnId:string;key:string;owner:number;pieces:string[];pictures:LinePicture[];voice:unknown;from:number;piece:number;now:boolean;stopped:boolean;title:string;app:string;urgent?:boolean;at?:number}
/** What every window is told: who is speaking, who waits, in order, and who was heard last. */
export interface LineRow {id:string;chatId:string;title:string;app:string;pieces:number;pictures:number;urgent?:boolean;at?:number}
/** A row with its words: the pieces, the one being read, and its pictures. */
export interface LineSpoken extends LineRow {turnId:string;text:string[];piece:number;shown:LinePicture[]}
// paused: the reply the floor was taken back from, while the line is held or a window records. aside: the replies set
// aside half heard, each waiting for its chat to be pressed. held: Hold the line is on. quiet: a window is recording.
// turns: Read in turn (off, a reply waits until its chat is pressed). rate: how much faster than its own speed each
// voice reads. next: the waiting reply that speaks by itself once the floor is free ('' when none will: nobody waits,
// or those who do are muted, wait for the chat open in the Room to close, or the line does not go on by itself). A
// muted chat's reply waits for a press and is nobody's turn, so it must not count as somebody about to speak.
export interface LineView {speaking:LineSpoken|null;paused:LineSpoken|null;waiting:LineRow[];aside:LineRow[];heard:LineRow[];held:boolean;quiet:boolean;turns:boolean;rate:number;next:string}
export const RATES=[1,1.2,1.4];
/** What main tells the window that plays an entry (on the `speech` channel, beside the sound itself). */
// rate: the line's reading speed, on top of the voice's own.
export type LineEvent={id:string;type:'play';key:string;pieces:string[];voice:unknown;from:number;rate:number}|{id:string;type:'yield'|'drop'};
type Out={
 /** Give the floor: the owner's window starts reading the entry from its `from` piece. */
 play:(owner:number,entry:LineEntry)=>void;
 /** Take the floor back: the window stops at once and says which piece it was in. */
 yield:(owner:number,id:string)=>void;
 /** The entry left the line without being read to its end. */
 drop:(owner:number,id:string)=>void;
 changed:()=>void;
};
const HEARD=12;

export class VoiceLine {
 private floor:LineEntry|null=null;private waiting:LineEntry[]=[];private aside:LineEntry[]=[];private heard:LineEntry[]=[];private held=false;private quiet=false;private turns=true;private muted=new Set<string>();rate=1;
 // sole: the one chat that may speak by itself for now (the Room has it open); the others wait. resting: the pause
 // between one reply read to its end and the next. turned: the line is held only because the owner turned to a chat
 // in the Room to talk to it (away), not by Hold the line.
 private sole='';private resting=false;private rests=0;private turned=false;
 // alive: whether a window can still play its entries. rest: waits a moment, then calls back (Koan 2026-12-22: a pause
 // between two speakers, so what is said next goes to the chat meant); without it the next one starts at once.
 constructor(private out:Out,private alive:(owner:number)=>boolean,private rest?:(then:()=>void)=>void){}
 private row=(entry:LineEntry):LineRow=>({id:entry.id,chatId:entry.chatId,title:entry.title,app:entry.app,pieces:entry.pieces.length,pictures:entry.pictures.length,...(entry.urgent?{urgent:true}:{}),...(entry.at?{at:entry.at}:{})});
 private spoken=(entry:LineEntry,piece:number):LineSpoken=>({...this.row(entry),turnId:entry.turnId,text:entry.pieces,piece,shown:entry.pictures});
 view():LineView{
  const front=this.waiting[0];
  return {speaking:this.floor&&this.spoken(this.floor,this.floor.piece),paused:!this.floor&&front?.stopped&&(this.held||this.quiet)?this.spoken(front,front.from):null,
   waiting:this.waiting.map(this.row),aside:this.aside.map(this.row),heard:this.heard.map(this.row),held:this.held,quiet:this.quiet,turns:this.turns,rate:this.rate,
   next:this.held||this.quiet||!this.turns?'':this.waiting.find(this.free)?.id||''};
 }
 // A waiting reply that may speak by itself: its chat is not muted, and it is the chat open in the Room when one is.
 private free=(entry:LineEntry)=>!this.muted.has(entry.chatId)&&(!this.sole||entry.chatId===this.sole)&&this.alive(entry.owner);
 /** Read in turn: on, replies are read one after another by themselves; off, each waits until it is pressed (play). */
 inTurn(on:boolean){if(this.turns===on)return;this.turns=on;this.advance();this.out.changed();}
 /** Chats muted in the Room (Koan 2026-12-19): their replies join the line and wait there, never read by themselves;
  * a press plays one. A chat removed from the Room is muted too. */
 mute(chatIds:string[]){this.muted=new Set(chatIds);this.advance();this.out.changed();}
 /** The Room has one chat open (Koan 2026-12-22): only that chat speaks by itself, and the others wait in the line
  * until it is closed (''). A press still plays any of them. */
 only(chatId:string){if(this.sole===chatId)return;this.sole=chatId;this.advance();this.out.changed();}
 /** How much faster than its own speed each voice reads. Whoever is speaking starts the piece it is in again at the
  * new speed (Koan 2026-12-13: the button changed nothing he could hear). */
 speed(rate:number){
  if(!RATES.includes(rate)||rate===this.rate)return;this.rate=rate;
  const entry=this.floor;if(entry){this.out.yield(entry.owner,entry.id);entry.from=entry.piece;this.give(entry);}
  this.out.changed();
 }
 /** The entry of one reply of a chat, wherever it is: speaking, waiting, set aside or heard ('' when none is). */
 entryOf(chatId:string,turnId:string){return [...(this.floor?[this.floor]:[]),...this.waiting,...this.aside,...this.heard].find(entry=>chatId&&turnId&&entry.chatId===chatId&&entry.turnId===turnId)?.id||'';}
 has(id:string){return this.floor?.id===id||this.waiting.some(entry=>entry.id===id)||this.aside.some(entry=>entry.id===id);}
 // stopped stays set on a reply that carries on, so the line knows the owner broke into it (join).
 private give(entry:LineEntry){this.floor=entry;this.resting=false;entry.piece=entry.from;this.out.play(entry.owner,entry);}
 // The floor goes back to the front of the line; its window reports where it stopped (at).
 private back(){const entry=this.floor;if(!entry)return;this.floor=null;entry.stopped=true;entry.from=entry.piece;this.waiting.unshift(entry);this.out.yield(entry.owner,entry.id);}
 // The floor is set aside, half heard: it keeps its place and waits for its chat to be pressed. A voice sample (no
 // chat) cannot be pressed again, so it simply ends.
 private park(){
  const entry=this.floor;if(!entry)return;this.floor=null;entry.stopped=true;entry.from=entry.piece;this.out.yield(entry.owner,entry.id);
  if(entry.chatId)this.aside=[entry,...this.aside.filter(row=>row.chatId!==entry.chatId)].slice(0,HEARD);else this.out.drop(entry.owner,entry.id);
 }
 // Heard: the last reply of each chat, newest first. A voice sample (no chat) is not kept.
 private keep(entry:LineEntry){entry.stopped=false;if(entry.chatId)this.heard=[entry,...this.heard.filter(row=>row.chatId!==entry.chatId)].slice(0,HEARD);}
 private advance(){
  if(this.floor||this.held||this.quiet||!this.turns||this.resting)return;
  for(let index=0;index<this.waiting.length;){const next=this.waiting[index];if(this.muted.has(next.chatId)||this.sole&&next.chatId!==this.sole){index++;continue;}this.waiting.splice(index,1);if(this.alive(next.owner)){this.give(next);return;}}
  // (An entry whose window has gone is dropped here, as it always was; `free` only tells who is next.)
 }
 // After a reply read to its end the line rests a moment before the next one starts; with nobody waiting there is
 // nothing to rest before. A rest that something else ended (a reply heard by hand) does not end a later one.
 private pause(){
  if(!this.rest||!this.waiting.length){this.advance();return;}
  const mine=++this.rests;
  this.resting=true;this.rest(()=>{if(!this.resting||mine!==this.rests)return;this.resting=false;this.advance();this.out.changed();});
 }
 /** A reply joins the end of the line. now: asked for by hand (Listen), so it takes the floor at once, even while the
  * line is held; whoever was speaking waits at the front. A newer reply from a chat takes the place of that chat's
  * older one that the owner broke into (Koan 2026-12-13: the latest one should play): one set aside half heard
  * leaves the line; one stopped part-way by a recording or the hold, waiting or carrying on since, gives the newer
  * reply its place. One that was never broken into keeps its turn. An urgent one (its chat is stopped until the owner
  * answers) goes before those that only have news, behind any other urgent one and behind a reply already begun.
  * False when the entry is already in the line. */
 join(entry:Omit<LineEntry,'from'|'piece'|'stopped'>){
  if(this.has(entry.id))return false;
  const row:LineEntry={...entry,from:0,piece:0,stopped:false};
  let floor=false,place=-1;
  if(row.chatId){
   const begun=(old:LineEntry)=>old.chatId===row.chatId&&old.stopped,left=[...this.aside.filter(old=>old.chatId===row.chatId)];
   this.aside=this.aside.filter(old=>old.chatId!==row.chatId);
   if(!row.now){
    const speaking=this.floor&&begun(this.floor)?this.floor:null;
    if(speaking){this.floor=null;this.out.yield(speaking.owner,speaking.id);left.push(speaking);floor=true;}
    place=this.waiting.findIndex(begun);left.push(...this.waiting.filter(begun));this.waiting=this.waiting.filter(old=>!begun(old));
   }
   for(const old of left)this.out.drop(old.owner,old.id);
  }
  if(row.now){this.back();this.give(row);}
  else if(floor)this.give(row);
  else{
   const news=row.urgent?this.waiting.findIndex(old=>!old.urgent&&!old.stopped):-1;
   if(place>=0)this.waiting.splice(place,0,row);else if(news>=0)this.waiting.splice(news,0,row);else this.waiting.push(row);
   this.advance();
  }
  this.out.changed();return true;
 }
 /** The window read the entry to its end (finished), or its reader stopped it: either way it has been heard. A window
  * whose floor was just taken back may still say it finished: then the entry does not wait on. */
 ended(id:string,owner:number,finished=true){
  if(this.floor?.id===id&&this.floor.owner===owner){this.keep(this.floor);this.floor=null;this.pause();this.out.changed();return;}
  const late=finished&&[...this.waiting,...this.aside].find(row=>row.id===id&&row.owner===owner);
  if(late){this.waiting=this.waiting.filter(row=>row!==late);this.aside=this.aside.filter(row=>row!==late);this.keep(late);this.out.changed();}
 }
 /** Where a window stopped when the floor was taken back: it carries on from that piece. */
 at(id:string,owner:number,piece:number){const entry=[...this.waiting,...this.aside].find(row=>row.id===id&&row.owner===owner);if(entry&&Number.isInteger(piece)&&piece>=0&&piece<entry.pieces.length&&piece!==entry.from){entry.from=piece;this.out.changed();}}
 /** The piece being read now, for windows that show the words. */
 progress(id:string,owner:number,piece:number){if(this.floor?.id===id&&this.floor.owner===owner&&Number.isInteger(piece)&&piece>=0&&piece<this.floor.pieces.length&&piece!==this.floor.piece){this.floor.piece=piece;this.out.changed();}}
 /** Hold the line: nobody speaks until it is let go. Whoever was speaking keeps its place. */
 hold(on:boolean){this.turned=false;if(this.held===on)return;this.held=on;if(on)this.back();else this.advance();this.out.changed();}
 /** A window records (dictation): the voice gives way and carries on when the microphone closes. */
 hush(on:boolean){if(this.quiet===on)return;this.quiet=on;if(on)this.back();else this.advance();this.out.changed();}
 /** Skip whoever is speaking: it counts as heard, and the next one starts. */
 skip(){const entry=this.floor;if(!entry)return;this.floor=null;this.keep(entry);this.out.yield(entry.owner,entry.id);this.out.drop(entry.owner,entry.id);this.advance();this.out.changed();}
 /** The owner is done with a chat's reply (Skip on its chat in the Room, or talking to it; Koan 2026-12-13): whatever
  * of that chat is speaking, half heard or waiting counts as heard and leaves the line, and the next one starts. */
 done(chatId:string){
  const speaking=this.floor?.chatId===chatId?this.floor:null,mine=(row:LineEntry)=>row.chatId===chatId;
  const gone=[...this.aside.filter(mine),...(speaking?[speaking]:[]),...this.waiting.filter(mine)];
  if(!chatId||!gone.length)return false;
  if(speaking){this.floor=null;this.out.yield(speaking.owner,speaking.id);}
  this.waiting=this.waiting.filter(row=>!mine(row));this.aside=this.aside.filter(row=>!mine(row));
  for(const row of gone)this.out.drop(row.owner,row.id);
  // The newest of them is the chat's last reply: Play again reads that one.
  this.keep(gone[gone.length-1]);this.advance();this.out.changed();return true;
 }
 /** The owner turned to another chat that has nothing to read: whoever is speaking stops at once and is set aside,
  * and the line goes on with whoever is next. hold: the line is held instead, so nobody starts speaking while the
  * owner talks to that chat (Koan 2026-12-22); Carry on, or hearing one, lets it go. */
 away(hold=false){
  if(!this.floor&&!(hold&&!this.held))return;
  this.park();if(hold){if(!this.held)this.turned=true;this.held=true;}else this.advance();this.out.changed();
 }
 /** The Room has gone. A line held only because the owner turned to a chat there is let go (2026-12-24, found beside
  * the chats missing from the Room): he never pressed Hold the line, and his replies would wait unread in every
  * window. One he held with Hold the line stays held. */
 left(){if(!this.turned)return;this.turned=false;this.held=false;this.advance();this.out.changed();}
 /** An entry leaves the line unread, wherever it is: what it asked has been answered. */
 gone(id:string){
  if(this.floor?.id===id){const entry=this.floor;this.floor=null;this.out.yield(entry.owner,entry.id);this.out.drop(entry.owner,entry.id);this.advance();this.out.changed();return true;}
  const entry=[...this.waiting,...this.aside].find(row=>row.id===id);if(!entry)return false;
  this.waiting=this.waiting.filter(row=>row!==entry);this.aside=this.aside.filter(row=>row!==entry);this.out.drop(entry.owner,entry.id);this.out.changed();return true;
 }
 /** Hear this one: a waiting entry jumps the line; one set aside half heard picks up where it was left; with again,
  * or for one already heard, it is read from its start. Whoever was speaking is set aside. player: the window that
  * reads it when its own window has gone. Lets go of a held line. */
 play(id:string,player:number,again=false){
  if(this.floor?.id===id){
   // Play again on the one speaking: it starts over.
   if(!again)return false;
   const entry=this.floor;this.out.yield(entry.owner,entry.id);entry.from=0;this.give(entry);this.out.changed();return true;
  }
  const entry=this.waiting.find(row=>row.id===id)||this.aside.find(row=>row.id===id)||this.heard.find(row=>row.id===id);
  if(!entry)return false;
  if(!this.alive(entry.owner)){if(!this.alive(player))return false;entry.owner=player;}
  const wasHeard=this.heard.includes(entry);
  this.park();this.waiting=this.waiting.filter(row=>row!==entry);this.aside=this.aside.filter(row=>row!==entry);this.heard=this.heard.filter(row=>row!==entry);
  if(again||wasHeard)entry.from=0;
  this.held=this.turned=false;this.give(entry);this.out.changed();return true;
 }
 /** A window takes one of its own entries out of the line. */
 remove(id:string,owner:number){
  if(this.floor?.id===id&&this.floor.owner===owner){const entry=this.floor;this.floor=null;this.out.yield(owner,entry.id);this.advance();this.out.changed();return;}
  const before=this.waiting.length+this.aside.length,mine=(row:LineEntry)=>row.id===id&&row.owner===owner;
  this.waiting=this.waiting.filter(row=>!mine(row));this.aside=this.aside.filter(row=>!mine(row));
  if(this.waiting.length+this.aside.length!==before)this.out.changed();
 }
 /** A window that closes or navigates takes its entries with it. */
 release(owner:number){
  const had=this.floor?.owner===owner||[...this.waiting,...this.aside].some(row=>row.owner===owner);
  if(this.floor?.owner===owner)this.floor=null;
  this.waiting=this.waiting.filter(row=>row.owner!==owner);this.aside=this.aside.filter(row=>row.owner!==owner);
  if(had){this.advance();this.out.changed();}
 }
 /** Speak replies was switched off: nothing more is read. */
 clear(){
  const entry=this.floor,dropped=[...this.waiting,...this.aside];this.floor=null;this.waiting=[];this.aside=[];
  if(entry)this.out.yield(entry.owner,entry.id);
  for(const row of [...(entry?[entry]:[]),...dropped])this.out.drop(row.owner,row.id);
  if(entry||dropped.length)this.out.changed();
 }
}
