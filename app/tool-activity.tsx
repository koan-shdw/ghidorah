// The action list under a reply (TRIS-TODO 4.1, Koan's pick A2 on 2026-10-10): like the Claude app, one closed
// line ("Ran 12 actions · 1 failed", or the current action while it works), rows in plain words in one rounded box,
// a row opens to its command and output, a read's lines or an edit's old and new lines. Tris's own internal steps
// are not listed.
import React,{useContext,useEffect,useRef,useState} from 'react';
import {ChatViewContext} from './chat-view';
import type {ToolCall} from './types';
import {Button} from './kit';

// The words of a step are in tool-words.ts, so main says them too (the Room).
import {activityInfo,base,object} from './tool-words';
export {activityInfo};

// A picture or document saved as its file (store.filePointers, both shapes): the file and its size.
const placeOf=(part:any)=>part?.source?.type==='file'?part.source:typeof part?.file?.path==='string'&&typeof part.file.bytes==='number'?part.file:null;
const placeText=(part:any)=>{const place=placeOf(part);return place?`${['document','pdf'].includes(part.type)?'Document':'Picture'}: ${place.path} (${Math.max(1,Math.round((place.bytes||0)/1024))} KB)`:'';};
// The pictures a result holds as their files (Koan 2026-12-15): a row that read a picture shows it small.
const pictureFile=/\.(png|jpe?g|gif|webp|avif|svg)$/i;
export function resultPictures(value:any):string[]{
 const parts=Array.isArray(value)?value:Array.isArray(value?.content)?value.content:[value];
 return [...new Set<string>(parts.map((part:any)=>placeOf(part)?.path).filter((file:unknown):file is string=>typeof file==='string'&&pictureFile.test(file)))].slice(0,4);
}
// A picture a tool read, small; a click opens it large in the app. It is shown under the grant a chat gets for a
// picture in its text (chatLink, inline), asked for when the row comes into sight; a file that has gone, or one a
// chat may not open, shows nothing.
function PictureThumb({turnId,file,small=false}:{turnId:string;file:string;small?:boolean}){
 const spot=useRef<HTMLSpanElement>(null),[seen,setSeen]=useState(false),[url,setUrl]=useState('');
 useEffect(()=>{const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){setSeen(true);observer.disconnect();}},{rootMargin:'200px'});if(spot.current)observer.observe(spot.current);return()=>observer.disconnect();},[]);
 useEffect(()=>{
  if(!seen)return;let current=true,granted='';
  const release=()=>{if(granted)void window.desktop.invoke('chatLink',{turnId,href:granted,inline:'close'}).catch(()=>{});};
  void window.desktop.invoke('chatLink',{turnId,href:file,inline:true}).then(value=>{granted=value.url;if(!current)release();else if(value.kind==='image')setUrl(value.url);},()=>{});
  return()=>{current=false;release();};
 },[turnId,file,seen]);
 const open=(event:React.MouseEvent)=>{event.preventDefault();event.stopPropagation();void window.desktop.invoke('chatLink',{turnId,href:file}).catch(()=>{});};
 return <span ref={spot} className={'activity-thumb'+(small?' is-small':'')}>{url&&<button type="button" title={'Open '+base(file)} aria-label={'Open the picture '+base(file)} onClick={open}><img alt="" src={url} draggable={false} onError={()=>setUrl('')}/></button>}</span>;
}
// A result as the text a person reads.
export function resultText(value:any):string{
 if(value==null)return '';
 if(typeof value==='string')return value;
 if(Array.isArray(value.content))return value.content.map((part:any)=>part?.type==='text'?part.text:'').join('\n');
 if(placeOf(value))return placeText(value);
 if(Array.isArray(value)&&value.some(placeOf))return value.map((part:any)=>part?.type==='text'?part.text:placeText(part)).filter(Boolean).join('\n');
 for(const key of ['output','stdout','content','result','text','error','message'])if(typeof value[key]==='string'&&value[key])return [value[key],key!=='stderr'&&typeof value.stderr==='string'?value.stderr:''].filter(Boolean).join('\n');
 return JSON.stringify(value,null,2);
}
// An edit's old and new lines: from the returned diff, else from what the edit asked for.
export function editLines(args:any,result:any){
 const lines:{sign:'-'|'+'|' ';text:string}[]=[],add=(sign:'-'|'+',text:unknown)=>{if(typeof text==='string')for(const line of text.split(/\r?\n/))lines.push({sign,text:line});};
 const diff=typeof result?.diff==='string'?result.diff:typeof args.patch==='string'?args.patch:typeof args.input==='string'&&/^\*\*\* Begin Patch/m.test(args.input)?args.input:'';
 if(diff){for(const line of diff.split(/\r?\n/))if(!/^(---|\+\+\+|@@|\*\*\*|diff |index )/.test(line)&&/^[-+ ]/.test(line))lines.push({sign:line[0] as '-'|'+'|' ',text:line.slice(1)});}
 else if(Array.isArray(args.edits))for(const edit of args.edits){add('-',edit?.old_string);add('+',edit?.new_string);}
 else if(typeof args.old_string==='string'||typeof args.new_string==='string'){add('-',args.old_string);add('+',args.new_string);}
 else add('+',args.content);
 return lines.length?lines.slice(0,400):null;
}
export function took(tool:ToolCall){
 if(tool.started==null||tool.finished==null)return '';
 const seconds=Math.max(0,(tool.finished-tool.started)/1000);
 return seconds<10?seconds.toFixed(1)+' s':seconds<60?Math.round(seconds)+' s':Math.floor(seconds/60)+' min '+Math.round(seconds%60)+' s';
}
function commandParts(command:string){
 return (command.match(/"[^"]*"|'[^']*'|\S+/g)||[]).map((part,index)=><React.Fragment key={index}>{index>0&&' '}<span className={index===0?'program':/^["']/.test(part)?'string':/^-/.test(part)?'flag':undefined}>{part}</span></React.Fragment>);
}

type Row=ReturnType<typeof activityInfo>&{tool:ToolCall};
const diffLines=(lines:NonNullable<ReturnType<typeof editLines>>)=><div className="activity-diff">{lines.map((line,index)=><div key={index} className={line.sign==='-'?'old':line.sign==='+'?'new':undefined}><i aria-hidden="true">{line.sign==='-'?'−':line.sign}</i>{line.text}</div>)}</div>;
/** What a call that has not run yet would do, as its row shows it once it has: an edit's lines, a command, or the
 * call itself. A waiting permission is read this way before it is answered (agent-view.tsx). */
export function AskedDetail({tool}:{tool:ToolCall}){
 const {kind,args}=activityInfo(tool),lines=kind==='edit'?editLines(args,null):null,command=String(args.command??args.cmd??'');
 if(lines)return diffLines(lines);
 if(kind==='command'&&command)return <div className="activity-term is-asked"><div className="activity-cmd"><span className="activity-ps" aria-hidden="true">$</span>{commandParts(command)}</div></div>;
 return <div className="activity-io"><span className="hint">{tool.name} · Input</span><pre>{typeof tool.args==='string'?tool.args:JSON.stringify(tool.args,null,2)}</pre></div>;
}
function Detail({row,fileLinks}:{row:Row;fileLinks:React.ReactNode}){
 const {tool,kind,state,args,result}=row,output=resultText(result),failed=state==='failed';
 if(kind==='command'||kind==='search'){
  const command=String(args.command??args.cmd??(tool.name+' '+[args.pattern??args.query,args.path].filter(v=>typeof v==='string').join(' ')));
  return <div className="activity-term"><div className="activity-cmd"><span className="activity-ps" aria-hidden="true">$</span>{commandParts(command)}</div>{state==='running'?<span className="activity-spin" role="status" aria-label="Running"/>:output?<pre className={failed?'failed':undefined}>{output}</pre>:<span className="hint">No output</span>}</div>;
 }
 if(kind==='read')return <>{fileLinks}<pre className="activity-code">{output}</pre></>;
 const lines=kind==='edit'?editLines(args,result):null;
 if(lines)return <>{fileLinks}{diffLines(lines)}{failed&&<pre className="failed">{output}</pre>}</>;
 return <div className="activity-io">{fileLinks}<span className="hint">{tool.name} · Input</span><pre>{typeof tool.args==='string'?tool.args:JSON.stringify(tool.args,null,2)}</pre>{tool.result!=null&&<><span className="hint">Output</span><pre className={failed?'failed':undefined}>{output}</pre></>}</div>;
}
function ActionRow({row,open:initial,fileLink,at}:{row:Row;open:boolean;fileLink:(file:string,tool:ToolCall)=>React.ReactNode;
 /** When the step started, shown in place of how long it took (a time line). */at?:string}){
 const [open,setOpen]=useState(initial),[whole,setWhole]=useState<{result:any}|null>(null),{tool,state,counts,words,files}=row,time=took(tool);
 // A pushed state carries long results cut; the open row shows the whole one.
 useEffect(()=>{if(open&&tool.resultCut&&!whole)void window.desktop.invoke('toolResult',{turnId:tool.turnId,id:tool.id}).then(result=>setWhole({result}),()=>{});},[open,tool.resultCut,tool.id,whole]);
 const shown=whole?{...activityInfo({...tool,result:whole.result}),tool:{...tool,result:whole.result}}:row;
 // The pictures the row read: the first one small on its line, all of them larger when it is open.
 const pictures=resultPictures(row.result),links=files.length?<div className="activity-files">{files.map(file=>fileLink(file,tool))}</div>:null;
 return <details className="activity" open={open} data-tool-id={tool.id} data-status={state} onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary><span className="activity-words">{words}</span>{!open&&pictures[0]&&<PictureThumb small turnId={tool.turnId} file={pictures[0]}/>}{counts&&<span className="activity-counts" aria-label={`${counts.added} lines added, ${counts.removed} lines removed`}><span>+{counts.added}</span> <span>−{counts.removed}</span></span>}{state==='running'&&<span className="activity-spin" role="status" aria-label="Running"/>}{state==='uncertain'&&<span className="activity-flag">needs checking</span>}{state==='stopped'&&<span className="activity-flag">stopped</span>}<span className="activity-chevron" aria-hidden="true">›</span>{(at||time)&&<span className="activity-time" title={at&&time?'Took '+time:undefined}>{at||time}</span>}</summary>
  {open&&<div className="activity-body"><Detail row={shown} fileLinks={pictures.length?<>{links}<div className="activity-pictures">{pictures.map(file=><PictureThumb key={file} turnId={tool.turnId} file={file}/>)}</div></>:links}/></div>}
 </details>;
}

// A page a model published (FEATURE-SPECS 4), like Claude's artifact card: its title, Open in the preview pane as
// the user, Open in browser, Copy link.
// What preview_page returned, as Claude Code records it (content blocks or their text) or as a JSON-RPC answer.
const pageOf=(value:any):any=>{value=object(value);if(value?.jsonrpc&&value.result)value=value.result;if(Array.isArray(value))value={content:value};value=value?.content?.length===1&&value.content[0]?.type==='text'?object(value.content[0].text):value;return typeof value?.link==='string'?value:null;};
function PageCard({tool,page}:{tool:ToolCall;page:{link:string;title:string;version:number}}){
 const [error,setError]=useState(''),[copied,setCopied]=useState(false);
 const open=(browser:boolean)=>void window.desktop.invoke('pageOpen',{turnId:tool.turnId,url:page.link,browser}).catch(e=>setError(String(e).replace(/^Error invoking remote method 'app': (?:Error: )?/,'').replace(/^Error: /,'')));
 return <section className="page-card" aria-label={'Page: '+page.title}>
  <span className="page-card-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 5h16v14H4zM4 9h16M8 13h5M8 16h8"/></svg></span>
  <span className="page-card-text"><strong>{page.title}</strong><span>Page · version {page.version}</span></span>
  <span className="page-card-actions"><Button variant="primary" onClick={()=>open(false)}>Open</Button><Button variant="outline" onClick={()=>open(true)}>Open in browser</Button><Button variant="outline" onClick={()=>void navigator.clipboard.writeText(page.link).then(()=>setCopied(true),()=>{})}>{copied?'Copied':'Copy link'}</Button></span>
  {error&&<p className="chat-link-error" role="alert">{error}</p>}
 </section>;
}

// A file a row names opens in the app, under the chat's own grant; a refusal is said under the rows.
function useFileLink(){
 const [error,setError]=useState('');
 async function openFile(event:React.MouseEvent,tool:ToolCall,href:string){event.preventDefault();event.stopPropagation();setError('');try{await window.desktop.invoke('chatLink',{turnId:tool.turnId,href});}catch(e){setError(String(e).replace(/^Error invoking remote method 'app': (?:Error: )?/,'').replace(/^Error: /,''));}}
 const fileLink=(file:string,tool:ToolCall)=><button type="button" className="activity-file" key={file} title={file} aria-label={'Open '+file} onClick={event=>void openFile(event,tool,file)}>{base(file)}</button>;
 return {fileLink,error};
}
/** One step outside a reply's action group, the same row: a step of an agent's time line (agent-view.tsx). */
export function ToolStep({tool,at}:{tool:ToolCall;at?:string}){
 const viewMode=useContext(ChatViewContext),{fileLink,error}=useFileLink();
 return <><ActionRow key={viewMode} row={{tool,...activityInfo(tool)}} open={viewMode==='verbose'} fileLink={fileLink} at={at}/>{error&&<p className="chat-link-error" role="alert">{error}</p>}</>;
}

export function ToolActivity({tools}:{tools:ToolCall[]}){
 const viewMode=useContext(ChatViewContext),{fileLink,error}=useFileLink(),[opened,setOpened]=useState({mode:viewMode,open:viewMode==='verbose'});
 const expanded=opened.mode===viewMode?opened.open:viewMode==='verbose';
 const rows=tools.map(tool=>({tool,...activityInfo(tool)})).filter(row=>!row.internal);
 if(!rows.length)return null;
 const failed=rows.filter(row=>row.state==='failed').length,current=rows.findLast(row=>row.state==='running'),count=rows.length+' '+(rows.length===1?'action':'actions');
 return <div className="activity-list"><details className="activity-group" key={viewMode} open={expanded} onToggle={event=>{if(event.target===event.currentTarget)setOpened({mode:viewMode,open:event.currentTarget.open});}} aria-label="Tool activity">
  <summary>{current?<><span className="activity-spin" role="status" aria-label="Working"/><span className="activity-words">{current.words}</span><span className="activity-more">· {count}</span></>:<span className="activity-words">Ran {count}</span>}{failed>0&&<span className="activity-failed">· {failed} failed</span>}<span className="activity-chevron" aria-hidden="true">›</span></summary>
  {expanded&&<div className="activity-group-body">{rows.map(row=><ActionRow key={row.tool.id} row={row} open={viewMode==='verbose'} fileLink={fileLink}/>)}</div>}
 </details>{error&&<p className="chat-link-error" role="alert">{error}</p>}
 {rows.filter(row=>row.key==='preview_page'&&row.args.action==='publish'&&row.state==='completed'&&pageOf(row.tool.result)).map(row=><PageCard key={row.tool.id} tool={row.tool} page={pageOf(row.tool.result)}/>)}</div>;
}
