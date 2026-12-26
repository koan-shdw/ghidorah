import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {keepLongAnswer,answersDirectory,LONG_ANSWER} from '../app/tool-answers';import {mcpExchange} from '../app/mcp-exchange';

const work=()=>fs.mkdtemp(path.join(os.tmpdir(),'tool-answers-'));
const saved=(result:any)=>/lines\):\n(.+)\n/.exec(result.content[0].text)?.[1]||'';

test('an answer too long to give whole is kept in the chat\'s own folder, and the model is told where (Koan, 2026-12-26)',async()=>{
  const root=await work(),folder=answersDirectory(root,'chat-one');
  try{
    assert.equal(folder,path.join(root,'.trismegistus','answers','chat-one'));
    // A short answer, and a chat with no folder, go as they are.
    const short={content:[{type:'text',text:'x'.repeat(LONG_ANSWER)}]};
    assert.equal(await keepLongAnswer(folder,short),short);await assert.rejects(fs.stat(folder),'nothing is written for a short answer');
    const long={content:[{type:'text',text:'x'.repeat(LONG_ANSWER+1)}]};assert.equal(await keepLongAnswer(undefined,long),long);
    // JSON on one line, as a connection sends it, with the same thing in structured form and a picture beside it.
    const rows=Array.from({length:3000},(_,i)=>({name:'tool-'+i,note:'MARKER-'+i})),text=JSON.stringify({rows}),picture={type:'image',data:'AAAA',mimeType:'image/png'};
    const kept=await keepLongAnswer(folder,{content:[{type:'text',text},picture],structuredContent:{rows},isError:false}),file=saved(kept);
    assert.equal(path.dirname(file),folder);assert.match(path.basename(file),/^answer-[0-9TZ-]+\.json$/);
    const written=await fs.readFile(file,'utf8');assert.deepEqual(JSON.parse(written),{rows},'all of it is there');
    assert.ok(written.split('\n').length>6000&&written.split('\n').every(line=>line.length<100),'a value to a line, so offset, limit and Grep work');
    assert.match(kept.content[0].text,new RegExp('^This answer is '+text.length.toLocaleString('en-US')+' characters'));assert.match(kept.content[0].text,/It begins:\n\{\n "rows": \[/);
    assert.ok(kept.content[0].text.length<3000,'the model gets the beginning, not the whole');
    assert.deepEqual(kept.content.slice(1),[picture]);assert.equal('structuredContent' in kept,false,'the long form does not ride along');assert.equal(kept.isError,false);
    assert.equal(await fs.readFile(path.join(root,'.trismegistus','answers','.gitignore'),'utf8'),'*\n','the answers stay out of the project\'s Git');
    // Plain text is kept as it came; structured output with no text is the answer.
    const plain=Array.from({length:9000},(_,i)=>'line '+i).join('\n'),keptPlain=await keepLongAnswer(folder,{content:[{type:'text',text:plain}]});
    assert.match(saved(keptPlain),/\.txt$/);assert.equal(await fs.readFile(saved(keptPlain),'utf8'),plain);
    const keptStructured=await keepLongAnswer(folder,{content:[],structuredContent:{rows}});assert.deepEqual(JSON.parse(await fs.readFile(saved(keptStructured),'utf8')),{rows});
    // Two answers in the same millisecond get two files. Answers older than two weeks are cleared when a new one is kept.
    const now=Date.now(),twice=await Promise.all([keepLongAnswer(folder,long,now),keepLongAnswer(folder,long,now)]);assert.notEqual(saved(twice[0]),saved(twice[1]));
    const later=await keepLongAnswer(folder,long,now+15*864e5),names=await fs.readdir(folder);assert.deepEqual(names,[path.basename(saved(later))]);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('a connection\'s long answer reaches Claude as the note, and the app\'s own tools the same',async()=>{
  const root=await work(),folder=answersDirectory(root,'chat-two'),text='y'.repeat(LONG_ANSWER+5),asked:any[]=[];
  try{
    const owner:any={request:async(operation:string,args:any)=>{asked.push([operation,args]);return {content:[{type:'text',text}]};}};
    const memory={tools:[{name:'read_web_page'}],call:async()=>({content:[{type:'text',text}]})},rows:any[]=[{id:'abc',name:'Fixture',enabled:true,status:'Connected'}];
    const call=(exchange:ReturnType<typeof mcpExchange>,server:string)=>exchange.handle(server,{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'big',arguments:{a:1}}},new AbortController().signal);
    for(const server of ['connection_abc','ghidorah']){
      const answer=await call(mcpExchange(owner,rows,memory,undefined,folder),server);
      assert.match(answer.result.content[0].text,/^This answer is 40,005 characters/,server);assert.equal(await fs.readFile(saved(answer.result),'utf8'),text,server);
    }
    assert.deepEqual(asked,[['call',{id:'abc',name:'big',arguments:{a:1}}]]);
    // With no folder for the chat the answer goes as it is.
    assert.equal((await call(mcpExchange(owner,rows,memory),'connection_abc')).result.content[0].text,text);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});
