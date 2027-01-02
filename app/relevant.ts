// What a chat keeps in reach on its message box (Koan 2027-01-02, his pick: version 1 of notes/mockups/relevant): at
// most one web link and one picture or page, each only while it is relevant, and nothing when nothing is.
// The rule (mine, restating his requirement): the newest of the chat's last RELEVANT_REPLIES finished replies that
// holds a web link gives the link, and the newest that shows a picture or a page gives that one. Older replies give
// nothing, so a chat that has moved on shows nothing. The window hides each while the thing itself is in view in the
// chat, and he can put each away (relevant-row.tsx).
import {Marked} from 'marked';
import {previewDirective} from './message-previews';

export interface Reply {id:string;text:string;busy?:boolean}
export interface RelevantLink {turnId:string;url:string;/** Its reply is the chat's last word: the chat waits for him. */waits:boolean}
export interface RelevantMedia {turnId:string;href:string;title:string}
export const RELEVANT_REPLIES=3;

const reader=new Marked({gfm:true},previewDirective);
/** A reply's web links and the pictures and pages it shows, each in the reply's order, read as the chat draws them
 * (chat-content.tsx): nothing inside code, a bare address as a link. */
export function shownIn(markdown:string){
 const links:string[]=[],media:{href:string;title:string}[]=[];
 reader.walkTokens(reader.lexer(markdown),token=>{
  if(token.type==='link'){if(/^https?:\/\/\S+$/i.test(token.href))links.push(token.href);}
  else if(token.type==='image')media.push({href:token.href,title:token.title||token.text||'Image'});
  else if(token.type==='preview')media.push({href:(token as unknown as {href:string}).href,title:'Preview'});
 });
 return {links,media};
}
/** replies: the chat's turns, oldest first. own: the addresses of the pages this chat published; in a reply with
 * several links, the last one to such a page is the link, else the reply's last link. */
export function relevant(replies:Reply[],own:string[]=[]):{link?:RelevantLink;media?:RelevantMedia}{
 const newest=replies[replies.length-1],pages=own.filter(Boolean).map(page=>page.replace(/\/+$/,''));
 let link:RelevantLink|undefined,media:RelevantMedia|undefined;
 for(const reply of replies.filter(row=>!row.busy&&row.text.trim()).slice(-RELEVANT_REPLIES).reverse()){
  if(link&&media)break;
  const shown=shownIn(reply.text);
  if(!link&&shown.links.length){
   const page=[...shown.links].reverse().find(url=>pages.some(own=>url===own||url.startsWith(own+'/')));
   link={turnId:reply.id,url:page||shown.links[shown.links.length-1],waits:reply.id===newest.id};
  }
  if(!media&&shown.media.length)media={turnId:reply.id,...shown.media[shown.media.length-1]};
 }
 return {link,media};
}
/** An address as its chip words it: no scheme, no www, nothing after the path. The whole address is the chip's title. */
export const linkWords=(url:string)=>url.replace(/^https?:\/\/(?:www\.)?/i,'').replace(/[?#].*$/,'').replace(/\/+$/,'');
