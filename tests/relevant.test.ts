import test from 'node:test';
import assert from 'node:assert/strict';
import {linkWords,relevant,shownIn,RELEVANT_REPLIES} from '../app/relevant';

// Koan 2027-01-02: the chat window keeps at most one link and one picture or page in reach, each only while relevant.
const reply=(id:string,text:string,busy=false)=>({id,text,busy});

test('a reply\'s web links and the pictures and pages it shows are read as the chat draws them',()=>{
 const shown=shownIn('See [the plan](https://example.org/plan) and https://example.net/a?b=1.\n\n```\nhttps://example.com/in-code\n::preview{file="code.html"}\n```\n\n![Poster](poster.png "The poster")\n\n::preview{file="page.html"}\n\n[local](notes.md) [mail](mailto:a@example.org)\n');
 assert.deepEqual(shown.links,['https://example.org/plan','https://example.net/a?b=1'],'web links only, a bare address too, nothing from a code block');
 assert.deepEqual(shown.media,[{href:'poster.png',title:'The poster'},{href:'page.html',title:'Preview'}]);
 assert.deepEqual(shownIn('Plain words.'),{links:[],media:[]});
});

test('the relevant link and the relevant picture or page come from the newest replies that hold one, and from no reply older than the last few',()=>{
 assert.deepEqual(relevant([]),{link:undefined,media:undefined});
 assert.deepEqual(relevant([reply('a','Nothing to open here.')]),{link:undefined,media:undefined},'nothing relevant, nothing shown');
 const chat=[reply('a','Old: https://example.org/old\n\n::preview{file="old.html"}\n'),reply('b','First https://example.org/one then https://example.org/two.\n\n![Poster](poster.png)\n'),reply('c','Picked. No link here.')];
 assert.deepEqual(relevant(chat),{link:{turnId:'b',url:'https://example.org/two',waits:false},media:{turnId:'b',href:'poster.png',title:'Poster'}},'the newest reply with a link gives its last link; it is not the chat\'s last word, so it does not say the chat waits');
 assert.deepEqual(relevant(chat.slice(0,2)).link,{turnId:'b',url:'https://example.org/two',waits:true},'the chat\'s last word: it waits for him');
 assert.deepEqual(relevant([...chat.slice(0,2),reply('c','Writing https://example.org/soon',true)]).link,{turnId:'b',url:'https://example.org/two',waits:false},'a reply still being written gives nothing yet, and the chat no longer waits for him');
 // One link and one picture, each from the newest reply that has one.
 assert.deepEqual(relevant([...chat,reply('d','New page:\n\n::preview{file="new.html"}\n')]),{link:{turnId:'b',url:'https://example.org/two',waits:false},media:{turnId:'d',href:'new.html',title:'Preview'}});
 // A chat that has moved on shows nothing.
 const later=[...chat,...Array.from({length:RELEVANT_REPLIES},(_,index)=>reply('n'+index,'Words only.'))];
 assert.deepEqual(relevant(later),{link:undefined,media:undefined});
 assert.deepEqual(relevant([...chat,reply('e',''),reply('f','   ')]).link?.turnId,'b','an empty reply is not counted');
});

test('among a reply\'s links, one to a page the chat published is the relevant one',()=>{
 const text='The page is at https://share.example/abc/ and the source at https://example.org/source.';
 assert.equal(relevant([reply('a',text)]).link?.url,'https://example.org/source');
 assert.equal(relevant([reply('a',text)],['https://share.example/abc/']).link?.url,'https://share.example/abc/');
 assert.equal(relevant([reply('a','Open https://share.example/abc/index.html or https://example.org/x')],['https://share.example/abc']).link?.url,'https://share.example/abc/index.html');
 assert.equal(relevant([reply('a','Open https://share.example/abcd or https://example.org/x')],['https://share.example/abc','']).link?.url,'https://example.org/x','another page\'s address that only begins the same is not the chat\'s page');
});

test('a chip words an address without its scheme, www, query or closing slash',()=>{
 assert.equal(linkWords('https://www.example.org/preview/opening-night/?v=2#top'),'example.org/preview/opening-night');
 assert.equal(linkWords('http://example.org/'),'example.org');
});
