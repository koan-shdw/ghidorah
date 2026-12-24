// Settings › Memory, and the "About you" step of setup (Koan 2026-12-24, version 2 of the mockup). The page lists
// the lines every chat reads about the user and the lines each app's chats read, one line each, to change or
// remove. The three questions are the same piece in setup and on the page, so answering again replaces the lines
// the last answers saved and leaves the others.
// Styles: settings-dialog.css (.memory-*, .about-you-*). No stylesheet import here: the unit tests load this file.
import React,{useEffect,useId,useRef,useState} from 'react';
import type {Snapshot} from './types';
import {SettingsCard} from './settings-dialog';
import {SidebarIcon} from './kit';
import {aboutYouLines,workStyles,type AboutYou} from './about-you';
import {DictationControls,DictationProblem,useDictation} from './dictation';

type Call=(method:string,args?:any)=>Promise<any>;
type Change={action:'add';content:string}|{action:'replace';old:string;content:string}|{action:'remove';old:string};
interface Layers {limits:{user:number;memory:number};user:string[];apps:{id:string;name:string;icon:string;lines:string[]}[]}
const message=(failure:unknown)=>String(failure).replace(/^Error: /,'').replace(/^Error invoking remote method 'app': (?:Error: )?/,'');
/** How much of a layer is used, counted the way the files are: the lines and the mark between them. */
export const memorySize=(lines:string[])=>lines.join('\n§\n').length;
export function MemoryMeter({lines,limit}:{lines:string[];limit:number}){
 return <p className="memory-meter">{memorySize(lines).toLocaleString('en')} of {limit.toLocaleString('en')} characters</p>;
}

function Lines({lines,empty,change}:{lines:string[];empty:string;change?:(changes:Change[])=>void}){
 const [editing,setEditing]=useState<string|null>(null),[text,setText]=useState('');
 return <ul className="memory-lines">
  {!lines.length&&<li className="memory-empty"><span>{empty}</span></li>}
  {lines.map(line=><li key={line}>{change&&editing===line
   ?<form onSubmit={event=>{event.preventDefault();const next=text.replace(/\s+/g,' ').trim();setEditing(null);if(next&&next!==line)change([{action:'replace',old:line,content:next}]);}}>
     <input autoFocus aria-label="Line" value={text} onChange={event=>setText(event.target.value)} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();setEditing(null);}}}/>
     <button className="primary" disabled={!text.trim()}>Save</button><button type="button" onClick={()=>setEditing(null)}>Cancel</button>
    </form>
   :<><span>{line}</span>{change&&<>
     <button type="button" className="memory-line-action" aria-label={'Change: '+line} title="Change" onClick={()=>{setText(line);setEditing(line);}}><SidebarIcon name="rename"/></button>
     <button type="button" className="memory-line-action" aria-label={'Remove: '+line} title="Remove" onClick={()=>change([{action:'remove',old:line}])}><SidebarIcon name="close"/></button>
    </>}</>}</li>)}
 </ul>;
}
function AddLine({label,add}:{label:string;add:(changes:Change[])=>void}){
 const [text,setText]=useState('');
 return <form className="memory-add" onSubmit={event=>{event.preventDefault();const content=text.replace(/\s+/g,' ').trim();if(!content)return;setText('');add([{action:'add',content}]);}}>
  <input aria-label={label} placeholder={label} value={text} onChange={event=>setText(event.target.value)}/><button disabled={!text.trim()}>Add</button>
 </form>;
}

// One question with a box and the app's own microphone: the words land where the caret is, as in the message box.
function Question({label,value,change,rows}:{label:string;value:string;change:(value:string)=>void;rows:number}){
 const box=useRef<HTMLTextAreaElement>(null),id=useId(),dictation=useDictation({chatId:'',draft:value,change,input:box});
 // The label stands beside its box, not around it, so the box's name is the question alone whatever is typed.
 return <div className="about-you-field"><label htmlFor={id}>{label}</label>
   <span className="about-you-box"><textarea id={id} ref={box} rows={rows} value={value} onChange={event=>change(event.target.value)} onKeyDown={event=>{if(rows===1&&event.key==='Enter')event.preventDefault();}}/><DictationControls dictation={dictation} disabled={false}/></span>
  <DictationProblem dictation={dictation}/></div>;
}
/** The three questions, in setup and on the Memory page. */
export function AboutYouQuestions({value,change}:{value:AboutYou;change:(next:AboutYou)=>void}){
 return <>
  <Question label="What should Ghidorah call you?" rows={1} value={value.name} change={name=>change({...value,name})}/>
  <Question label="What do you work on?" rows={2} value={value.work} change={work=>change({...value,work})}/>
  <div className="about-you-field"><span id="about-you-styles">How do you like to work?</span>
   <div className="about-you-styles" role="group" aria-labelledby="about-you-styles">{workStyles.map(style=><button type="button" className="about-you-style" key={style.id} aria-pressed={value.styles.includes(style.id)} onClick={()=>change({...value,styles:value.styles.includes(style.id)?value.styles.filter(id=>id!==style.id):[...value.styles,style.id]})}>{style.label}</button>)}</div>
  </div>
 </>;
}
/** The setup step: the questions, and under them the lines as they will be saved. Next saves them. */
export function AboutYouStep({value,change}:{value:AboutYou;change:(next:AboutYou)=>void}){
 const lines=aboutYouLines(value);
 return <><section className="about-you-settings"><h3>About you</h3>
   <SettingsCard title="Three questions"><AboutYouQuestions value={value} change={change}/></SettingsCard>
   <SettingsCard title="Ghidorah will remember"><p>Every chat reads these lines before your first message.</p><Lines lines={lines} empty="Answer a question and its line shows here."/><MemoryMeter lines={lines} limit={4000}/></SettingsCard>
  </section><p className="hint">Skip this and nothing is saved. The lines can be read and changed in Settings › Memory.</p></>;
}

export function MemorySettings({state,call}:{state:Snapshot;call:Call}){
 const [layers,setLayers]=useState<Layers|null>(null),[error,setError]=useState(''),[undo,setUndo]=useState<{target:'user'|'app';app?:string;line:string}|null>(null);
 const [asking,setAsking]=useState<AboutYou|null>(null),[busy,setBusy]=useState(false);
 const load=()=>call('memoryView').then(view=>{setLayers(view);},failure=>setError(message(failure)));
 useEffect(()=>{void load();},[]);
 const put=(target:'user'|'app',app:string|undefined,lines:string[])=>setLayers(current=>current&&(target==='user'?{...current,user:lines}:{...current,apps:current.apps.map(row=>row.id===app?{...row,lines}:row)}));
 const edit=(target:'user'|'app',app?:string)=>(changes:Change[])=>{
  if(busy)return;setBusy(true);
  void call('memoryEdit',{target,app,operations:changes}).then(result=>{
   put(target,app,result.lines);setError(result.error);
   setUndo(result.success&&changes.length===1&&changes[0].action==='remove'?{target,app,line:changes[0].old}:null);
  },failure=>setError(message(failure))).finally(()=>setBusy(false));
 };
 const answered=!!state.aboutYou&&aboutYouLines(state.aboutYou).length>0;
 const answer=()=>{
  if(busy||!asking)return;setBusy(true);
  void call('aboutYouSave',asking).then(result=>{put('user',undefined,result.lines);setError(result.error);if(result.success)setAsking(null);},failure=>setError(message(failure))).finally(()=>setBusy(false));
 };
 if(!layers)return <section className="memory-settings">{error?<p className="error" role="alert">{error}</p>:<p className="hint" role="status">Reading memory…</p>}</section>;
 return <section className="memory-settings">
  <SettingsCard title="About you"><p>Every chat reads these lines before your first message.</p>
   <Lines lines={layers.user} empty="Nothing saved yet." change={edit('user')}/>
   <AddLine label="Add a line" add={edit('user')}/>
   <MemoryMeter lines={layers.user} limit={layers.limits.user}/>
   {asking
    ?<SettingsCard title="Three questions"><AboutYouQuestions value={asking} change={setAsking}/><div className="actions"><button className="primary" disabled={busy} onClick={answer}>Save answers</button><button disabled={busy} onClick={()=>setAsking(null)}>Cancel</button></div></SettingsCard>
    :<div className="settings-action-row"><span>Your name, your work and how you like to work</span><button onClick={()=>setAsking(state.aboutYou||{name:'',work:'',styles:[]})}>{answered?'Answer the three questions again':'Answer three questions'}</button></div>}
  </SettingsCard>
  <SettingsCard title="Your apps"><p>Each app keeps its own lines. Every chat of that app reads them, and no other chat does.</p>
   {layers.apps.map((app,index)=><details className="memory-app" key={app.id} open={index===0||undefined}>
    <summary><span className="memory-app-mark" aria-hidden="true">{app.icon?<img src={app.icon} alt=""/>:app.name.slice(0,2).toUpperCase()}</span><strong>{app.name}</strong><small>{app.lines.length?app.lines.length+(app.lines.length===1?' line · ':' lines · ')+memorySize(app.lines).toLocaleString('en')+' of '+layers.limits.memory.toLocaleString('en')+' characters':'Nothing saved yet'}</small></summary>
    <Lines lines={app.lines} empty="Nothing saved yet. A chat of this app saves a line when something is decided." change={edit('app',app.id)}/>
    <AddLine label={'Add a line for '+app.name} add={edit('app',app.id)}/>
   </details>)}
   {!layers.apps.length&&<p className="hint">No apps yet. Save a project as an app and its chats share one memory.</p>}
  </SettingsCard>
  <SettingsCard title="How lines get here"><p>A model saves a line when you tell it something that should last. You can change or remove any line here, and the change reaches every chat with its next message.</p></SettingsCard>
  {undo&&<p className="memory-undo" role="status">Removed “{undo.line}”. <button className="link-button" onClick={()=>edit(undo.target,undo.app)([{action:'add',content:undo.line}])}>Put it back</button></p>}
  {error&&<p className="error" role="alert">{error}</p>}
 </section>;
}
