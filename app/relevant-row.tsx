import './relevant-row.css';
import React,{useEffect,useMemo,useState} from 'react';
import {Icon} from './kit';
import {errorText} from './error-text';
import {linkWords,relevant,RELEVANT_REPLIES,type Reply} from './relevant';

type Call=(method:string,args?:any)=>Promise<any>;
type Away={link?:string;media?:string};
const KEY='relevant-away';
const readAway=(chatId:string):Away=>{try{return JSON.parse(localStorage.getItem(KEY)||'{}')[chatId]||{};}catch{return {};}};
// The newest 200 chats' choices are kept.
const writeAway=(chatId:string,value:Away)=>{try{const all=JSON.parse(localStorage.getItem(KEY)||'{}');delete all[chatId];all[chatId]=value;const ids=Object.keys(all);for(const id of ids.slice(0,Math.max(0,ids.length-200)))delete all[id];localStorage.setItem(KEY,JSON.stringify(all));}catch{/* The choice then lasts until the window closes. */}};

/** One row on the message box, in the box's own slot above it (Koan 2027-01-02, his pick: version 1 of
 * notes/mockups/relevant): the chat's one relevant link at the left, its one relevant picture or page at the right.
 * Each shows only while it is relevant (relevant.ts) and out of view: the link leaves while more than nine tenths of
 * it can be seen in the chat, the picture or page while half of it can. The cross puts one away until a later reply
 * brings another. With nothing to show there is no row. */
export function RelevantRow({chatId,replies,own,scroller,call}:{chatId:string;replies:Reply[];own:string[];scroller:React.RefObject<HTMLElement|null>;call:Call}){
 const key=replies.filter(row=>!row.busy&&row.text.trim()).slice(-RELEVANT_REPLIES).map(row=>row.id+':'+row.text.length).join('|')+'>'+(replies[replies.length-1]?.id||'')+'>'+own.join(' ');
 const found=useMemo(()=>relevant(replies,own),[key]);
 const [away,setAway]=useState(()=>readAway(chatId)),[error,setError]=useState('');
 const link=found.link&&away.link!==found.link.turnId+' '+found.link.url?found.link:undefined,media=found.media&&away.media!==found.media.turnId+' '+found.media.href?found.media:undefined;
 // In view in the chat: taken as seen until the chat says otherwise, so a new reply's link does not flash here.
 const [seen,setSeen]=useState({link:true,media:true});
 useEffect(()=>{
  const root=scroller.current;setSeen({link:true,media:true});if(!root||!link&&!media)return;
  let watch:IntersectionObserver|undefined,timer=0;
  const find=(selector:string,name:'chatHref'|'previewHref',value:string)=>[...root.querySelectorAll<HTMLElement>(selector)].reverse().find(node=>node.dataset[name]===value&&!node.closest('.user-message'));
  const start=(again:boolean)=>{
   const anchor=link&&find('a[data-chat-href]','chatHref',link.url),shown=media&&find('[data-preview-href]','previewHref',media.href);
   // A picture taller than the chat counts by the chat's height.
   watch=new IntersectionObserver(entries=>{for(const entry of entries){
    const whole=Math.min(entry.boundingClientRect.height,entry.rootBounds?.height||Infinity),share=whole?entry.intersectionRect.height/whole:0;
    if(entry.target===anchor)setSeen(now=>({...now,link:share>.9}));else setSeen(now=>({...now,media:share>=.5}));
   }},{root,threshold:Array.from({length:21},(_,step)=>step/20)});
   if(anchor)watch.observe(anchor);if(shown)watch.observe(shown);
   const missing=!!link&&!anchor||!!media&&!shown;
   // Not drawn in the chat (yet): looked for once more, then it counts as out of view.
   if(missing&&again)timer=window.setTimeout(()=>{watch?.disconnect();start(false);},600);
   else if(missing)setSeen(now=>({link:anchor?now.link:false,media:shown?now.media:false}));
  };
  start(true);
  return ()=>{watch?.disconnect();clearTimeout(timer);};
 },[scroller,link?.turnId,link?.url,media?.turnId,media?.href]);
 // The picture or page itself, small: asked for only while its chip shows, and given back after.
 const wanted=!!media&&!seen.media,[shown,setShown]=useState<{url:string;href:string;name:string;kind:'image'|'html'}|null>(null);
 useEffect(()=>{
  setShown(null);if(!wanted||!media)return;let current=true,url='';
  const release=()=>{if(url)void call('chatLink',{turnId:media.turnId,href:url,inline:'close'}).catch(()=>{});};
  void call('chatLink',{turnId:media.turnId,href:media.href,inline:true}).then(value=>{url=value.url;if(current)setShown(value);else release();},()=>{});
  return ()=>{current=false;release();};
 },[wanted,media?.turnId,media?.href]);
 const put=(next:Away)=>{setAway(next);writeAway(chatId,next);},failed=(reason:unknown)=>setError(errorText(reason).replace(/^Error: /,''));
 const showLink=!!link&&!seen.link,showMedia=!!media&&!seen.media&&!!shown;
 if(!showLink&&!showMedia)return null;
 return <div className="relevant-row">
  {showLink&&<span className="relevant-chip relevant-link">
   <button type="button" className="relevant-open" title={link.url} onClick={()=>{setError('');void call('chatLink',{turnId:link.turnId,href:link.url}).catch(failed);}}><Icon name="globe"/><span>{linkWords(link.url)}</span>{link.waits&&<small>waits for your answer</small>}</button>
   <button type="button" className="relevant-away" aria-label="Put this link away" title="Put it away" onClick={()=>put({...away,link:link.turnId+' '+link.url})}><Icon name="close"/></button>
  </span>}
  {error&&<span className="chat-link-error" role="alert">{error}</span>}
  <span className="relevant-gap"/>
  {showMedia&&<span className="relevant-chip relevant-media">
   {/* A press opens it large, as Preview in app does on the page in the chat (inline-content.tsx). */}
   <button type="button" className="relevant-open" title="See it large" onClick={()=>{setError('');void call('chatLink',{turnId:media.turnId,href:shown.href||media.href}).then(result=>{if(result?.chatFile)return call('chatFiles',{...result.chatFile,action:'preview'});}).catch(failed);}}>
    <span className="relevant-mini">{shown.kind==='image'?<img src={shown.url} alt="" draggable={false}/>:<iframe src={shown.url} title="" sandbox="allow-scripts" referrerPolicy="no-referrer" tabIndex={-1}/>}</span><span>{media.title==='Preview'||media.title==='Image'?shown.name:media.title}</span>
   </button>
   <button type="button" className="relevant-away" aria-label="Put this picture or page away" title="Put it away" onClick={()=>put({...away,media:media.turnId+' '+media.href})}><Icon name="close"/></button>
  </span>}
 </div>;
}
