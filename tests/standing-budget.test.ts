// Koan, 2026-12-24: a budget that is checked. Everything counted here is read by a model before the user's first
// word, in every chat. The numbers are the measured size plus a little room: a test that fails here means the
// standing text grew. Cut something else, or raise the number on purpose and say why in the commit.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Store} from '../app/store';
import {engineIdentity,engineSurface,ghidorahText,handover,managementText,replyRule} from '../app/history';
import {actionGuidance,backgroundProcessTool} from '../app/background-work';
import {appChatContext,appChatsContext,saveApp} from '../app/saved-apps';
import {engineMemoryTarget,engineMemoryTool,memoryContext,memoryTools} from '../app/project-memory';
import {rlmContext,rlmHistoryTool} from '../app/rlm-history';
import {chatTools} from '../app/chat-coordination';
import {chatHistoryTool} from '../app/chat-context';
import {outputTool} from '../app/chat-files';
import {goalTool} from '../app/goals';
import {inspectionTool} from '../app/work-coordination';
import {webTools} from '../app/web-research';
import appTools from '../plugins/trismegistus-permissions/app-tools.json';
import documentTools from '../plugins/trismegistus-permissions/document-tools.json';
import imageTools from '../plugins/trismegistus-permissions/image-tools.json';
import previewTools from '../plugins/trismegistus-permissions/preview-tools.json';

const words=(text:string)=>text.split(/\s+/).filter(Boolean).length;
const negative=/\b(never|don't|do not|must not|avoid)\b/i;

test('the words a model reads before the user’s first word stay inside their budget',()=>{
 // A usual chat: it belongs to one of a dozen saved apps, the app has other chats, and nothing is saved in memory yet.
 const store=new Store(':memory:'),project=store.project(),chat=store.chat(project.id);
 const siblings=Array.from({length:8},(_,index)=>{const row=store.chat(project.id);store.update<any>('chat',row.id,{title:'An earlier chat about part '+index});return row.id;});
 const home=saveApp(store,{name:'Atlas',current:'A map viewer for the desktop, with offline tiles.',repositories:['I:/DEV/atlas'],chatIds:[chat.id,...siblings]});
 for(let index=0;index<12;index++)saveApp(store,{name:'Another App '+index,current:'Its own description, which stays in list_apps.',repositories:['I:/DEV/another-'+index]});
 const app=appChatContext(store,chat)+'\n'+rlmContext(store,chat),scratch=/taskScratchHint='([^']+)'/.exec(readFileSync('app/main.ts','utf8'))![1];
 const standing=ghidorahText(managementText(app,false)+'\n\n'+scratch+'\n\n'+actionGuidance+'\n\n'+memoryContext({user:'',memory:''},home.name));
 const status=ghidorahText(appChatsContext(store,chat)+'\nChat goal: not set. Follow the current user message. A goal_status call is only needed if the user asks about the goal.\n\n','status');
 const sizes={everyMessage:words(replyRule),standing:words(standing),status:words(status),identity:words(engineIdentity+' '+engineSurface)};
 // Measured 2026-12-24: 233, 672, 121 and 87. Before that day the once-per-session text was about 1,200 words, with
 // every saved app's folders and description in it, and it ran straight into the user's sentence.
 assert.ok(sizes.everyMessage<=240,'with every message: '+sizes.everyMessage+' words');
 assert.ok(sizes.standing<=700,'once per session: '+sizes.standing+' words');
 assert.ok(sizes.status<=150,'status, when it changes: '+sizes.status+' words');
 assert.ok(sizes.identity<=95,'identity and chat surface: '+sizes.identity+' words');
 // The first message of a session carries all of it, once, in marked parts, and ends with the user's own words.
 const turn=store.accept('first',chat.id,'Where is the tile cache?','deepseek-flash'),first=handover(store.all('turn'),[],turn,undefined,undefined,'',[standing,status].join('\n\n'),false).prompt;
 assert.ok(first.startsWith(replyRule+'\n\n<ghidorah_context>'));assert.ok(first.endsWith('</ghidorah_status>\n\nCurrent user message:\nWhere is the tile cache?'));
 assert.equal(first.split('Do the work the user asks for').length,2,'each rule is said once');
 // Every rule says what to do.
 assert.doesNotMatch(standing+status+engineIdentity+engineSurface,negative);
 store.db.close();
});

test('Ghidorah’s own tool descriptions stay inside their budget',()=>{
 const tools=[...appTools,...chatTools,...documentTools,...imageTools,...(Array.isArray(previewTools)?previewTools:[previewTools]),...memoryTools,...webTools,backgroundProcessTool,chatHistoryTool,rlmHistoryTool,outputTool,goalTool,inspectionTool] as {name:string;description:string}[];
 const total=words(tools.map(tool=>tool.description).join(' '));
 // Measured 2026-12-24: 1,778 words over 28 tools, the longest 143.
 assert.ok(total<=1870,'tool descriptions: '+total+' words over '+tools.length+' tools');
 for(const tool of tools){assert.ok(words(tool.description)<=150,tool.name+': '+words(tool.description)+' words');}
});

// 2026-12-24: a Hermes model's own memory tool is described by Ghidorah's two layers (its own text was 230 words
// about personal notes and skills), and its skills are listed by name.
test('the text Ghidorah gives a Hermes model for its memory tool and skills stays short and says what to do',()=>{
 // Measured 2026-12-24: 153 words.
 assert.ok(words(engineMemoryTool)<=160,'memory tool: '+words(engineMemoryTool)+' words');
 assert.match(engineMemoryTool,/Target "user".*read by every chat\. Target "memory".*every chat of that app/);
 assert.doesNotMatch(engineMemoryTool+engineMemoryTarget,negative);
 const config=readFileSync('app/main/backend.ts','utf8');
 assert.match(config,/skills:\{index:'names',/);assert.match(config,/tool_description:engineMemoryTool,target_description:engineMemoryTarget\}/);
});
