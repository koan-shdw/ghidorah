import fs from 'node:fs/promises';
import path from 'node:path';

// Claude Code moves a tool answer over about 50,000 characters into its own folder and hands the model a path there.
// That folder is not ours: it holds the sign-in and every transcript, so it is closed but for a narrow door, and on
// 2026-12-26 a chat could not open a 125,000-character answer from a connection. An answer that long is kept here
// instead, in the chat's own folder inside its working folder, where Read, Grep and commands reach it like any other
// file. The model gets where it is and how it begins. JSON is written a value to a line, so offset, limit and Grep
// work; as one line Read cuts it short.
export const LONG_ANSWER=40000;
const KEEP_DAYS=14,BEGINS=2000;
const isJson=(text:string)=>{try{const value=JSON.parse(text);return !!value&&typeof value==='object';}catch{return false;}};
const byLine=(text:string)=>isJson(text)?JSON.stringify(JSON.parse(text),null,1):text;
/** The folder a chat's long answers are kept in: beside its plans, in the folder the app keeps in a working folder. */
export const answersDirectory=(workingFolder:string,chatId:string)=>path.join(workingFolder,'.trismegistus','answers',chatId);
/** A tool answer as the model should get it: itself, or where all of it was written and how it begins. */
export async function keepLongAnswer(folder:string|undefined,result:any,now=Date.now()){
  if(!folder||!result||typeof result!=='object')return result;
  const parts:any[]=Array.isArray(result.content)?result.content:[],texts=parts.filter(part=>part?.type==='text'&&typeof part.text==='string');
  // A tool with structured output repeats it as text. When it does not, the structured form is the answer.
  const body=texts.length?texts.map(part=>byLine(part.text)).join('\n\n'):result.structuredContent===undefined?'':JSON.stringify(result.structuredContent,null,1);
  const length=texts.length?texts.reduce((sum,part)=>sum+part.text.length,0):body.length;
  if(length<=LONG_ANSWER)return result;
  await fs.mkdir(folder,{recursive:true});
  // The answers stay out of the project's Git whatever its own ignore rules say.
  await fs.writeFile(path.join(path.dirname(folder),'.gitignore'),'*\n',{flag:'wx'}).catch(()=>{});
  for(const name of await fs.readdir(folder))try{const old=path.join(folder,name);if(now-(await fs.stat(old)).mtimeMs>KEEP_DAYS*864e5)await fs.unlink(old);}catch{}
  const stamp=new Date(now).toISOString().replace(/[:.]/g,'-'),json=!texts.length||texts.length===1&&isJson(texts[0].text);
  let file='';
  for(let n=0;;n++)try{file=path.join(folder,'answer-'+stamp+(n?'-'+n:'')+(json?'.json':'.txt'));await fs.writeFile(file,body,{flag:'wx'});break;}catch(error:any){if(error?.code!=='EEXIST'||n>50)throw error;}
  const note='This answer is '+length.toLocaleString('en-US')+' characters, too long to give whole. All of it is in this file ('+body.split('\n').length.toLocaleString('en-US')+' lines):\n'+file+'\nRead it there with offset and limit, or search it with Grep.\n\nIt begins:\n'+body.slice(0,BEGINS);
  const {structuredContent:_,...rest}=result;
  return {...rest,content:[{type:'text',text:note},...parts.filter(part=>!texts.includes(part))]};
}
