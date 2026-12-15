// What a window says aloud (Koan 2026-11-15). One thing plays at a time in a window: a reply (the Listen button or the
// Speak replies switch), an app's voice, or a voice being tried in the Voices window. The main process returns the
// plain voice piece by piece; this file adds the voice's effects and plays each piece as it arrives, so a long reply
// starts within about a second. No React in this file.
// One voice for the whole app (Koan 2026-12-12): a window no longer starts reading by itself. It puts the reply in
// main's line (voice-line.ts) and reads it when main gives it the floor (`play`), stops when main takes the floor back
// (`yield`) and says which piece it was in, so the reply carries on from there later.
import {spokenPictures,spokenPieces} from './spoken-text';
import {RATE,render} from './voice-effects';
import type {LineEvent} from './voice-line';
import type {SpokenEvent} from './voice-worker';
import type {SavedVoice} from './voices';

/** What every voice says when it is tried out. */
export const SAMPLE='Done. The update is out, and all four checks passed. Two things are still open.';
const GAP=0.22;   // seconds of quiet between two pieces
// line: the entry of main's line this job reads ('' for the plain voice asked by the Voices editor). from: the piece
// of that entry the job started at; ended: the pieces heard to their end since.
type Job={key:string;id:string;voice:SavedVoice;raw:Float32Array[]|null;next:number;sources:Set<AudioBufferSourceNode>;heard:boolean;done:boolean;settle:(finished:boolean)=>void;line:string;from:number;ended:number};
let context:AudioContext|null=null,current:Job|null=null,connected=false,problem:{key:string;text:string}|null=null;
// asked: what this window asked for by hand (Listen, a voice sample) and has not been heard to its end, by line entry.
const asked=new Map<string,{key:string;settle:(finished:boolean)=>void}>(),listeners=new Set<()=>void>(),hushed=new Set<()=>void>();
const notify=()=>{for(const listener of listeners)listener();};
const reason=(error:unknown)=>String(error).replace(/^Error: /,'').replace(/^Error invoking remote method 'app': (?:Error: )?/,'');
const invoke=(method:string,args:object)=>window.desktop.invoke(method,args);
const answered=(id:string,finished:boolean)=>{const row=asked.get(id);if(!row)return;asked.delete(id);row.settle(finished);notify();};

/** The worker's 16-bit sound as samples between -1 and 1. */
export function pcmSamples(base64:string){
 const text=atob(base64),bytes=new Uint8Array(text.length);
 for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);
 const pcm=new Int16Array(bytes.buffer,0,bytes.length>>1),samples=new Float32Array(pcm.length);
 for(let i=0;i<pcm.length;i++)samples[i]=pcm[i]/32767;
 return samples;
}
// report: main hears that the entry is over; false when main itself took the floor back and the entry waits on.
function finish(job:Job,finished:boolean,report=true){
 if(current!==job)return;
 current=null;for(const source of job.sources){source.onended=null;try{source.stop();}catch{/* already ended */}}job.sources.clear();
 job.settle(finished);
 if(job.line&&report){void invoke('lineEnded',{id:job.line,finished}).catch(()=>{});answered(job.line,finished);}
 notify();
}
function halt(report=true){
 const job=current;if(!job)return;
 void invoke('speakStop',{id:job.id}).catch(()=>{});finish(job,false,report);
}
function receive(event:SpokenEvent|LineEvent){
 // The voice gives way to the microphone (Koan 2026-12-12). Main takes the floor back from the line itself; a hush
 // stops what is outside the line (the Voices editor's take) and whoever plays sound of its own hears of it.
 if(event.type==='hush'){if(current&&!current.line)halt();for(const listener of hushed)listener();return;}
 if(event.type==='play'){void start(event.key,event.pieces.slice(event.from),event.voice as SavedVoice,false,event.id,event.from,event.rate);return;}
 if(event.type==='yield'){const job=current;if(job&&job.line===event.id){const at=job.from+job.ended;halt(false);void invoke('lineAt',{id:event.id,at}).catch(()=>{});}return;}
 if(event.type==='drop'){answered(event.id,false);return;}
 const job=current;if(!job||event.id!==job.id)return;
 if(event.type==='audio'&&event.pcm){
  const samples=pcmSamples(event.pcm);
  if(job.raw){job.raw.push(samples);return;}
  const audio=context!,shaped=render(samples,job.voice.fx),buffer=audio.createBuffer(1,shaped.length,RATE),source=audio.createBufferSource();
  buffer.getChannelData(0).set(shaped);source.buffer=buffer;source.connect(audio.destination);
  const at=Math.max(audio.currentTime+0.03,job.next);source.start(at);job.next=at+buffer.duration+GAP;
  job.sources.add(source);
  source.onended=()=>{
   job.sources.delete(source);job.ended++;
   if(job.done&&!job.sources.size)finish(job,true);else if(job.line)void invoke('linePiece',{id:job.line,piece:job.from+job.ended}).catch(()=>{});
  };
  if(!job.heard){job.heard=true;notify();}
 }else if(event.type==='end'){job.done=true;if(job.raw||!job.sources.size)finish(job,true);}
 else if(event.type==='error'){problem={key:job.key,text:event.text||'The voice stopped.'};finish(job,false);}
}
function connect(){if(!connected){connected=true;window.desktop.onSpeech(receive);}}
// rate: the line's reading speed, on top of the voice's own.
function start(key:string,pieces:string[],voice:SavedVoice,raw:boolean,line='',from=0,rate=1){
 halt();connect();
 problem=null;
 if(!raw){context??=new AudioContext({sampleRate:RATE});void context.resume();}
 return new Promise<Float32Array[]|boolean>(resolve=>{
  const job:Job={key,id:crypto.randomUUID(),voice,raw:raw?[]:null,next:0,sources:new Set(),heard:false,done:false,line,from,ended:0,settle:finished=>resolve(job.raw?(finished?job.raw:false):finished)};
  current=job;notify();
  invoke('speakStart',{id:job.id,pieces,voice,rate}).catch(error=>{if(current===job)problem={key,text:reason(error)};finish(job,false);});
 });
}
export const speaker={
 /** Read text aloud in a voice, now: it takes the floor, and whoever was speaking waits. Settles true when it was
  * heard to the end. chatId: the chat it belongs to; label: what the line calls it when it belongs to none. */
 say(key:string,text:string,voice:SavedVoice,chatId='',label='',turnId=''){
  const pieces=spokenPieces(text);if(!pieces.length)return Promise.resolve(false);
  connect();problem=null;
  const id='say-'+crypto.randomUUID();
  return new Promise<boolean>(resolve=>{
   asked.set(id,{key,settle:resolve});notify();
   invoke('lineJoin',{id,key,pieces,voice,chatId,label,turnId,pictures:turnId?spokenPictures(text):[],now:true}).then(result=>{if(result?.joined===false)answered(id,false);},error=>{problem={key,text:reason(error)};answered(id,false);});
  });
 },
 /** A reply read aloud by the Speak replies switch: it joins the end of the app's one line and is spoken once,
  * however many windows show its chat. */
 after(key:string,text:string,voice:SavedVoice,auto:string,chatId:string){
  const pieces=spokenPieces(text);if(!pieces.length)return;
  connect();void invoke('lineJoin',{id:auto,key,pieces,voice,chatId,turnId:auto,pictures:spokenPictures(text)}).catch(()=>{});
 },
 /** The plain voice saying a short text in one go, without effects and without playing it, for the Voices window's
  * editor, which adds the effects itself as the sliders move. */
 async plain(key:string,text:string,voice:SavedVoice){
  const parts=await start(key,[text.trim()],voice,true);
  return Array.isArray(parts)&&parts.length?parts[0]:null;
 },
 /** Stop what this window is saying, and take back what it asked for by hand and has not said yet. */
 stop(){halt();for(const id of [...asked.keys()]){void invoke('lineRemove',{id}).catch(()=>{});answered(id,false);}},
 /** Told when a dictation stops this window's speech, for sound the window plays itself (the Voices editor's loop). */
 onHush(listener:()=>void){connect();hushed.add(listener);return()=>{hushed.delete(listener);};},
 /** What is speaking in this window now, or ''. */
 key(){return current?.key||'';},
 /** '' when this key is not speaking, 'loading' until its first sound (or while it waits for the floor), then 'playing'. */
 phase(key:string):''|'loading'|'playing'{
  if(current?.key===key)return current.heard?'playing':'loading';
  for(const row of asked.values())if(row.key===key)return 'loading';
  return '';
 },
 /** What stopped this key's speech last, if anything did. */
 problem(key:string){return problem?.key===key?problem.text:'';},
 subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};},
};
