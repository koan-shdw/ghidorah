// The words on the Room's stage (Koan 2026-12-19: lists and headings came out as one block). The reply is drawn as its
// chat draws it, and the piece the voice is reading lights up where it stands, without moving a word: the pieces are
// found in the drawn words (they were cut from the same reply, without its markup) and lit with a highlight. Its
// pictures are under the words, so they are left out here; a link opens in the browser.
import React,{useLayoutEffect,useMemo,useRef} from 'react';
import {Marked,type RendererObject} from 'marked';
import DOMPurify from 'dompurify';
import {previewDirective} from './message-previews';
import {linkParts,type RoomLink} from './room';

const escape=(text:string)=>text.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const draw:RendererObject={link({href,title,tokens}){return `<a href="#" data-room-href="${escape(href)}"${title?` title="${escape(title)}"`:''}>${this.parser.parseInline(tokens)}</a>`;},image(){return '';},html({text}){return escape(text);}};
const parser=new Marked({gfm:true,renderer:draw},{extensions:[{...previewDirective.extensions![0],renderer:()=>''} as any]});
const WORD=/[\p{L}\p{N}]+/gu;

/** The web links a reply holds, each once, in order: its links and bare addresses. */
export function replyLinks(markdown:string){
 const found=[...markdown.matchAll(/\]\((https?:\/\/[^\s)]+)\)|\bhttps?:\/\/[^\s<>()\]"'`]+/g)].map(match=>(match[1]||match[0]).replace(/[.,;:!?]+$/,''));
 return [...new Set(found)].filter(url=>!/^https?:\/\/(?:localhost|127\.)/.test(url)).slice(0,12);
}
/** Plain words with their web links live (Koan 2027-01-02: every web address in the Room is a link): a card's
 * sentence, what he asked, what a chat asks him. links: the links the words show by other words (a card's head). A
 * press of a link is the link's alone: the card under it is neither pressed, opened nor dragged. */
export function RoomLinks({text,links,link}:{text:string;links?:RoomLink[];link:(url:string)=>void}){
 return <>{linkParts(text,links).map((part,index)=>typeof part==='string'?part:<a key={index} className="room-link" href="#" title={part.url} draggable={false} onPointerDown={event=>event.stopPropagation()} onDoubleClick={event=>event.stopPropagation()} onClick={event=>{event.preventDefault();event.stopPropagation();link(part.url);}}>{part.text}</a>)}</>;
}
/** Where each piece lies in the drawn words: [first,last] word, or null for one not found. The search runs forward,
 * so a sentence said twice lights where the voice is. A piece is found by its first words; a bare address is read by
 * its site, so a word may sit between two of them. */
export function pieceSpans(words:string[],pieces:string[]):([number,number]|null)[]{
 const low=words.map(word=>word.toLowerCase());let at=0;
 return pieces.map(piece=>{
  const want=(piece.match(WORD)||[]).map(word=>word.toLowerCase());if(!want.length)return null;
  const head=want.slice(0,Math.min(3,want.length));
  for(let start=at;start<low.length;start++){
   if(low[start]!==head[0])continue;
   let index=start,ok=true;
   for(const word of head.slice(1)){const next=low.indexOf(word,index+1);if(next<0||next>index+3){ok=false;break;}index=next;}
   if(!ok)continue;
   // The piece's last word nearest to where its count of words would end it (an address drawn whole has more words).
   const ideal=start+want.length-1,end=Math.min(low.length-1,ideal+Math.max(4,Math.round(want.length/3))),lastWord=want[want.length-1];
   let last=Math.min(ideal,low.length-1);
   for(let probe=start,best=Infinity;probe<=end;probe++)if(low[probe]===lastWord&&Math.abs(probe-ideal)<best){best=Math.abs(probe-ideal);last=probe;}
   at=Math.min(last+1,low.length);return [start,Math.min(last,low.length-1)];
  }
  return null;
 });
}

type Highlights={set:(name:string,value:unknown)=>void;delete:(name:string)=>void};
const highlights=()=>(globalThis as any).CSS?.highlights as Highlights|undefined;
const Lit=(globalThis as any).Highlight as (new(...ranges:Range[])=>unknown)|undefined;

/** The reply, drawn. piece: the piece being read (-1: none); done pieces are left as they are. link: a link pressed. */
export function RoomWords({text,pieces,piece,live,link,onRange}:{text:string;pieces:string[];piece:number;live:boolean;link:(url:string)=>void;onRange?:(range:Range|null)=>void}){
 const box=useRef<HTMLDivElement>(null);
 const html=useMemo(()=>({__html:DOMPurify.sanitize(parser.parse(text,{async:false}) as string,{ALLOWED_TAGS:['p','br','hr','h1','h2','h3','h4','h5','h6','strong','em','del','blockquote','ul','ol','li','a','pre','code','table','thead','tbody','tr','th','td','span'],ALLOWED_ATTR:['href','data-room-href','title','start','align'],ALLOW_DATA_ATTR:false,ADD_URI_SAFE_ATTR:['data-room-href']})}),[text]);
 // Every word of the drawn reply, where it lies, and where each piece is among them.
 const found=useRef<{words:{node:Text;start:number;end:number}[];spans:([number,number]|null)[]}>({words:[],spans:[]});
 useLayoutEffect(()=>{
  const words:{node:Text;start:number;end:number}[]=[],walk=document.createTreeWalker(box.current!,NodeFilter.SHOW_TEXT);
  for(let node=walk.nextNode() as Text|null;node;node=walk.nextNode() as Text|null)for(const match of node.data.matchAll(WORD))words.push({node,start:match.index!,end:match.index!+match[0].length});
  found.current={words,spans:pieceSpans(words.map(word=>word.node.data.slice(word.start,word.end)),pieces)};
 },[html,pieces.join('\n')]);
 useLayoutEffect(()=>{
  const marks=highlights(),span=piece>=0?found.current.spans[piece]:null;
  let range:Range|null=null;
  if(span){const {words}=found.current,first=words[span[0]],last=words[span[1]];range=document.createRange();range.setStart(first.node,first.start);range.setEnd(last.node,last.end);}
  if(marks&&Lit){if(range&&live)marks.set('room-on',new Lit(range));else marks.delete('room-on');}
  onRange?.(range);
  return()=>{marks?.delete('room-on');};
 },[html,piece,live,pieces.join('\n')]);
 return <div ref={box} className="room-words" dangerouslySetInnerHTML={html} onClick={event=>{const anchor=(event.target as HTMLElement).closest<HTMLAnchorElement>('a[data-room-href]');if(!anchor)return;event.preventDefault();const url=anchor.dataset.roomHref||'';if(/^https?:\/\//i.test(url))link(url);}}/>;
}
