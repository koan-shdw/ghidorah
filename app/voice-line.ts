// One voice for the whole app (Koan 2026-12-12): replies read aloud wait in one line, across every window, so two
// windows never talk at once and no reply is dropped. One entry has the floor; the rest wait in order. The window
// that asked plays its own entry when main gives it the floor. Recording, or Hold the line, takes the floor back: the
// entry returns to the front and carries on later from the piece it was stopped in. No Electron in this file.
/** A picture in a reply (a `::preview` line): what it points at, and the piece of the reply it comes with. */
export interface LinePicture {href:string;piece:number}
// turnId: the message the reply answers, for its pictures. stopped: the floor was taken back from it part-way.
export interface LineEntry {id:string;chatId:string;turnId:string;key:string;owner:number;pieces:string[];pictures:LinePicture[];voice:unknown;from:number;piece:number;now:boolean;stopped:boolean;title:string;app:string}
/** What every window is told: who is speaking, who waits, in order, and who was heard last. */
export interface LineRow {id:string;chatId:string;title:string;app:string;pieces:number;pictures:number}
/** A row with its words: the pieces, the one being read, and its pictures. */
export interface LineSpoken extends LineRow {turnId:string;text:string[];piece:number;shown:LinePicture[]}
// paused: the reply the floor was taken back from, while the line is held or a window records. held: Hold the line is
// on. quiet: a window is recording. turns: Read in turn (off, a reply waits until its chat is pressed). rate: how much
// faster than its own speed each voice reads.
export interface LineView {speaking:LineSpoken|null;paused:LineSpoken|null;waiting:LineRow[];heard:LineRow[];held:boolean;quiet:boolean;turns:boolean;rate:number}
export const RATES=[1,1.2,1.4];
/** What main tells the window that plays an entry (on the `speech` channel, beside the sound itself). */
export type LineEvent={id:string;type:'play';key:string;pieces:string[];voice:unknown;from:number}|{id:string;type:'yield'|'drop'};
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
 private floor:LineEntry|null=null;private waiting:LineEntry[]=[];private heard:LineEntry[]=[];private held=false;private quiet=false;private turns=true;rate=1;
 // alive: whether a window can still play its entries.
 constructor(private out:Out,private alive:(owner:number)=>boolean){}
 private row=(entry:LineEntry):LineRow=>({id:entry.id,chatId:entry.chatId,title:entry.title,app:entry.app,pieces:entry.pieces.length,pictures:entry.pictures.length});
 private spoken=(entry:LineEntry,piece:number):LineSpoken=>({...this.row(entry),turnId:entry.turnId,text:entry.pieces,piece,shown:entry.pictures});
 view():LineView{
  const front=this.waiting[0];
  return {speaking:this.floor&&this.spoken(this.floor,this.floor.piece),paused:!this.floor&&front?.stopped&&(this.held||this.quiet)?this.spoken(front,front.from):null,
   waiting:this.waiting.map(this.row),heard:this.heard.map(this.row),held:this.held,quiet:this.quiet,turns:this.turns,rate:this.rate};
 }
 /** Read in turn: on, replies are read one after another by themselves; off, each waits until it is pressed (play). */
 inTurn(on:boolean){if(this.turns===on)return;this.turns=on;this.advance();this.out.changed();}
 /** How much faster than its own speed each voice reads, from the next reply given the floor. */
 speed(rate:number){if(!RATES.includes(rate)||rate===this.rate)return;this.rate=rate;this.out.changed();}
 has(id:string){return this.floor?.id===id||this.waiting.some(entry=>entry.id===id);}
 private give(entry:LineEntry){this.floor=entry;entry.stopped=false;entry.piece=entry.from;this.out.play(entry.owner,entry);}
 // The floor goes back to the front of the line; its window reports where it stopped (at).
 private back(){const entry=this.floor;if(!entry)return;this.floor=null;entry.stopped=true;entry.from=entry.piece;this.waiting.unshift(entry);this.out.yield(entry.owner,entry.id);}
 // Heard: the last reply of each chat, newest first. A voice sample (no chat) is not kept.
 private keep(entry:LineEntry){entry.stopped=false;if(entry.chatId)this.heard=[entry,...this.heard.filter(row=>row.chatId!==entry.chatId)].slice(0,HEARD);}
 private advance(){
  if(this.floor||this.held||this.quiet||!this.turns)return;
  while(this.waiting.length){const next=this.waiting.shift()!;if(this.alive(next.owner)){this.give(next);return;}}
 }
 /** A reply joins the end of the line. now: asked for by hand (Listen), so it takes the floor at once, even while the
  * line is held; whoever was speaking waits at the front. False when the entry is already in the line. */
 join(entry:Omit<LineEntry,'from'|'piece'|'stopped'>){
  if(this.has(entry.id))return false;
  const row:LineEntry={...entry,from:0,piece:0,stopped:false};
  if(row.now){this.back();this.give(row);}else{this.waiting.push(row);this.advance();}
  this.out.changed();return true;
 }
 /** The window read the entry to its end (finished), or its reader stopped it: either way it has been heard. A window
  * whose floor was just taken back may still say it finished: then the entry does not wait on. */
 ended(id:string,owner:number,finished=true){
  if(this.floor?.id===id&&this.floor.owner===owner){this.keep(this.floor);this.floor=null;this.advance();this.out.changed();return;}
  const late=finished&&this.waiting.find(row=>row.id===id&&row.owner===owner);
  if(late){this.waiting=this.waiting.filter(row=>row!==late);this.keep(late);this.out.changed();}
 }
 /** Where a window stopped when the floor was taken back: it carries on from that piece. */
 at(id:string,owner:number,piece:number){const entry=this.waiting.find(row=>row.id===id&&row.owner===owner);if(entry&&Number.isInteger(piece)&&piece>=0&&piece<entry.pieces.length&&piece!==entry.from){entry.from=piece;this.out.changed();}}
 /** The piece being read now, for windows that show the words. */
 progress(id:string,owner:number,piece:number){if(this.floor?.id===id&&this.floor.owner===owner&&Number.isInteger(piece)&&piece>=0&&piece<this.floor.pieces.length&&piece!==this.floor.piece){this.floor.piece=piece;this.out.changed();}}
 /** Hold the line: nobody speaks until it is let go. Whoever was speaking keeps its place. */
 hold(on:boolean){if(this.held===on)return;this.held=on;if(on)this.back();else this.advance();this.out.changed();}
 /** A window records (dictation): the voice gives way and carries on when the microphone closes. */
 hush(on:boolean){if(this.quiet===on)return;this.quiet=on;if(on)this.back();else this.advance();this.out.changed();}
 /** Skip whoever is speaking: it counts as heard, and the next one starts. */
 skip(){const entry=this.floor;if(!entry)return;this.floor=null;this.keep(entry);this.out.yield(entry.owner,entry.id);this.out.drop(entry.owner,entry.id);this.advance();this.out.changed();}
 /** Hear this one now: a waiting entry jumps the line, a heard one is read again from its start. player: the window
  * that reads it when its own window has gone. Lets go of a held line. */
 play(id:string,player:number){
  const waiting=this.waiting.find(row=>row.id===id),entry=waiting||this.heard.find(row=>row.id===id);
  if(!entry||this.floor?.id===id)return false;
  if(!this.alive(entry.owner)){if(!this.alive(player))return false;entry.owner=player;}
  this.back();this.waiting=this.waiting.filter(row=>row!==entry);this.heard=this.heard.filter(row=>row!==entry);
  if(!waiting)entry.from=0;
  this.held=false;this.give(entry);this.out.changed();return true;
 }
 /** A window takes one of its own entries out of the line. */
 remove(id:string,owner:number){
  if(this.floor?.id===id&&this.floor.owner===owner){const entry=this.floor;this.floor=null;this.out.yield(owner,entry.id);this.advance();this.out.changed();return;}
  const before=this.waiting.length;this.waiting=this.waiting.filter(row=>!(row.id===id&&row.owner===owner));
  if(this.waiting.length!==before)this.out.changed();
 }
 /** A window that closes or navigates takes its entries with it. */
 release(owner:number){
  const had=this.floor?.owner===owner||this.waiting.some(row=>row.owner===owner);
  if(this.floor?.owner===owner)this.floor=null;
  this.waiting=this.waiting.filter(row=>row.owner!==owner);
  if(had){this.advance();this.out.changed();}
 }
 /** Speak replies was switched off: nothing more is read. */
 clear(){
  const entry=this.floor,dropped=this.waiting;this.floor=null;this.waiting=[];
  if(entry)this.out.yield(entry.owner,entry.id);
  for(const row of [...(entry?[entry]:[]),...dropped])this.out.drop(row.owner,row.id);
  if(entry||dropped.length)this.out.changed();
 }
}
