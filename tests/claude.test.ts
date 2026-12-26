import test from 'node:test';
import assert from 'node:assert/strict';
import {ClaudeSession,claudeEnvironment,claudeSignInLink,protectedClaudeAction,protectedClaudeTool,claudeSettings,claudeFolderReadRules,nativePlanFile} from '../app/claude';
import {SecretScrubber} from '../app/redaction';
import fs from 'node:fs/promises';
import path from 'node:path';

test('native file checks inspect destinations, not source text mentioning credentials',async()=>{
  const directory=await fs.mkdtemp(path.join(process.cwd(),'work/permission-path-')),privateRoot=path.join(directory,'private');
  for(const name of ['Write','Edit','MultiEdit','NotebookEdit'])assert.equal(await protectedClaudeTool({file_path:'verify.js',content:'process.env.TEMP // auth.json',new_string:'auth.json'},privateRoot,directory,undefined,name),false);
  assert.equal(await protectedClaudeTool({file_path:'auth.json',content:'ordinary'},privateRoot,directory,undefined,'Write'),true);
  assert.equal(await protectedClaudeTool({command:'cat auth.json'},privateRoot,directory,undefined,'Bash'),true);
});

test('native Plan permits only Markdown documents in its owned folder, never a redirected target',async()=>{
  const root=await fs.mkdtemp(path.join(process.cwd(),'work/plan-path-')),plans=path.join(root,'plans'),outside=path.join(root,'outside'),file=path.join(plans,'proposal.md');await fs.mkdir(plans);await fs.mkdir(outside);
  assert.equal(await nativePlanFile('Write',{file_path:file},plans),true);
  assert.equal(await nativePlanFile('Edit',{file_path:file},plans),true);
  for(const [name,target] of [['Write',path.join(outside,'proposal.md')],['Write',path.join(plans,'command.ps1')],['Write',path.join(plans,'sub','proposal.md')],['Bash',file]])assert.equal(await nativePlanFile(name,{file_path:target},plans),false);
  await fs.rmdir(plans);await fs.symlink(outside,plans,process.platform==='win32'?'junction':'dir');assert.equal(await nativePlanFile('Write',{file_path:file},plans),false);
});

test('Claude inherits only OS essentials, never provider keys, alternate endpoints or Node options',()=>{
  // 2026-12-24: where Windows keeps installed programs is an OS essential, so a command a model runs finds them.
  const env=claudeEnvironment({Path:'C:\\tools',USERPROFILE:'C:\\Users\\fixture',ProgramFiles:'C:\\Program Files','PROGRAMFILES(X86)':'C:\\Program Files (x86)',ANTHROPIC_API_KEY:'secret',ANTHROPIC_AUTH_TOKEN:'secret',ANTHROPIC_BASE_URL:'https://wrong.invalid',DEEPSEEK_API_KEY:'secret',JEV_API_KEY:'secret',NODE_OPTIONS:'--require bad.js',CLAUDE_CODE_USE_BEDROCK:'1',CLAUDE_CODE_DISABLE_AUTO_MEMORY:'0',PYTHONDONTWRITEBYTECODE:'0'});
  assert.deepEqual(env,{PATH:'C:\\tools',USERPROFILE:'C:\\Users\\fixture',ProgramFiles:'C:\\Program Files','ProgramFiles(x86)':'C:\\Program Files (x86)',PYTHONDONTWRITEBYTECODE:'1',CLAUDE_CODE_DISABLE_AUTO_MEMORY:'1',PSExecutionPolicyPreference:'Bypass'});
});
test('only Claude Code\'s own sign-in link, coming back to this computer, is opened (Koan 12-17)',()=>{
  const back='?code=true&redirect_uri='+encodeURIComponent('http://localhost:59822/callback')+'&state=x',good='https://claude.com/cai/oauth/authorize'+back;
  assert.equal(claudeSignInLink(good),good);
  for(const bad of ['--hidden','C:\\Apps\\Ghidorah.exe','trismegistus://chat/1','http://claude.com/cai/oauth/authorize'+back,'https://claude.com.evil.invalid/cai/oauth/authorize'+back,'https://claude.com@evil.invalid/oauth/authorize'+back,'https://claude.com/other'+back,'https://claude.com/cai/oauth/authorize?redirect_uri='+encodeURIComponent('https://evil.invalid/callback'),'https://claude.com/cai/oauth/authorize'])assert.equal(claudeSignInLink(bad),null,bad);
});
test('Claude fixed protection catches credential paths and stores independently of permission mode',()=>{
  const root='C:\\Users\\fixture\\AppData\\Local\\Trismegistus';
  for(const input of [{file_path:'C:\\Users\\fixture\\.claude\\credentials.json'},{command:'cmdkey /list'},{command:'security find-generic-password'},{file_path:root+'\\hermes\\auth.json'}])assert.equal(protectedClaudeAction(input,root),true);
  assert.equal(protectedClaudeAction({file_path:'C:\\Projects\\readme.md'},root),false);
  const deny=claudeSettings(root).permissions.deny;
  for(const rule of ['Edit(~/.claude/**)','Write(~/.claude/**)','Read(~/.codex/**)'])assert.ok(deny.includes(rule),rule);
});

// 2026-12-26: Claude Code saves a long tool answer in its own folder; the chat that got it could not open it.
test('a chat reads the long tool answers Claude Code saved for its own session, and nothing else in that folder',async()=>{
  const home=await fs.mkdtemp(path.join(process.cwd(),'work/saved-answers-home-')),held={USERPROFILE:process.env.USERPROFILE,HOME:process.env.HOME};
  const mine='0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',theirs='11111111-2222-4333-8444-555555555555',folder=path.join(home,'.claude'),project=path.join(folder,'projects','I--DEV'),data=path.join(home,'data');
  const answer=path.join(project,mine,'tool-results','toolu_fixture.txt'),files={answer,deep:path.join(project,mine,'tool-results','sub','b.txt'),other:path.join(project,theirs,'tool-results','a.txt'),transcript:path.join(project,mine+'.jsonl'),subagent:path.join(project,mine,'subagents','a.jsonl'),lookalike:path.join(project,mine,'tool-results2','a.txt'),key:path.join(folder,'.credentials.json')};
  for(const file of Object.values(files)){await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,'fixture');}
  await fs.symlink(folder,path.join(project,mine,'tool-results','out'),process.platform==='win32'?'junction':'dir');
  process.env.USERPROFILE=home;process.env.HOME=home;
  try{
    const blocked=(name:string,input:any,session?:string)=>protectedClaudeTool(input,data,home,undefined,name,session);
    assert.equal(await blocked('Read',{file_path:answer,offset:100,limit:50},mine),false,'Read opens its own saved answer');
    assert.equal(await blocked('Read',{file_path:files.deep},mine),false);
    assert.equal(await blocked('Grep',{pattern:'^- [A-Za-z]+:',path:answer,output_mode:'content'},mine),false,'Grep searches its own saved answer');
    if(process.platform==='win32')assert.equal(await blocked('Read',{file_path:answer.toUpperCase().replace(home.toUpperCase(),home)},mine),false,'Windows paths ignore case');
    for(const [why,name,input,session] of [
      ['another session',  'Read',{file_path:files.other},mine],
      ['no session known', 'Read',{file_path:answer},undefined],
      ['a session ID that is not one','Read',{file_path:path.join(project,'..','tool-results','a.txt')},'..'],
      ['the transcript',   'Read',{file_path:files.transcript},mine],
      ['a subagent record','Read',{file_path:files.subagent},mine],
      ['a look-alike folder','Read',{file_path:files.lookalike},mine],
      ['the sign-in file', 'Read',{file_path:files.key},mine],
      ['climbing out',     'Read',{file_path:path.join(project,mine,'tool-results','..','..',mine+'.jsonl')},mine],
      ['a link out',       'Read',{file_path:path.join(project,mine,'tool-results','out','.credentials.json')},mine],
      ['a link out, Grep', 'Grep',{pattern:'token',path:path.join(project,mine,'tool-results','out')},mine],
      ['listing the folder','Glob',{pattern:'*',path:path.dirname(answer)},mine],
      ['a command',        'Bash',{command:'cat "'+answer+'"'},mine],
      ['writing',          'Write',{file_path:answer,content:'changed'},mine],
      ['editing',          'Edit',{file_path:answer,old_string:'a',new_string:'b'},mine],
      ['a notebook edit',  'NotebookEdit',{notebook_path:answer,new_source:'x'},mine],
    ] as [string,string,any,string|undefined][])assert.equal(await blocked(name,input,session),true,why);
  }finally{for(const [name,value] of Object.entries(held))if(value===undefined)delete process.env[name];else process.env[name]=value;}
});

test('the Read rules close Claude Code\'s folder to a file named with @, except the saved tool answers',()=>{
  const deny=claudeSettings('C:\\Users\\fixture\\AppData\\Local\\Trismegistus').permissions.deny,rules=claudeFolderReadRules();
  assert.equal(deny.includes('Read(~/.claude/**)'),false,'the whole-folder Read rule would close the saved answers too');
  for(const rule of rules)assert.ok(deny.includes('Read('+rule+')'),rule);
  assert.equal(rules.some(rule=>/\[[!^]/.test(rule)),false,'Claude Code reads [!p] and [^p] as p');
  // Claude Code's matcher as measured on 2.1.354: * and ? stay inside one name, a rule that matches a folder closes
  // what is in it, and Windows ignores case.
  const pattern=(rule:string)=>new RegExp('^'+rule.replace(/\[[^\]]*\]|[.+^${}()|\\*?]/g,part=>part.length>1?'['+part.slice(1,-1).replace(/[\\\]^]/g,'\\$&')+']':part==='*'?'[^/]*':part==='?'?'[^/]':'\\'+part)+'$',process.platform==='win32'?'i':'');
  const patterns=rules.map(pattern),closed=(file:string)=>file.split('/').some((_,i,parts)=>i>0&&patterns.some(p=>p.test(parts.slice(0,i+1).join('/'))));
  const session='0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',project='~/.claude/projects/I--DEV/';
  for(const file of ['~/.claude/.credentials.json','~/.claude/settings.json','~/.claude/history.jsonl','~/.claude/CLAUDE.md','~/.claude/plans/p.md','~/.claude/p','~/.claude/project/x','~/.claude/projects2/I--DEV/'+session+'/tool-results/a.txt','~/.claude/projects/index.json',project+session+'.jsonl',project+'memory/MEMORY.md',project+session+'/subagents/a.jsonl',project+session+'/notes.txt',project+session+'/tool-result/a.txt',project+session+'/tool-results2/a.txt',...[...'~$@#%+=_-0q'].map(letter=>'~/.claude/'+letter+'x')])assert.equal(closed(file),true,file);
  for(const file of [project+session+'/tool-results/toolu_fixture.txt',project+session+'/tool-results/sub/b.txt'])assert.equal(closed(file),false,file);
});

test('the data folder guard covers the folder and what is in it, never a sibling whose name starts the same (TRIS-TODO 0.14: Trismegistus2)',()=>{
  const root='C:\\Users\\fixture\\AppData\\Local\\Trismegistus';
  for(const input of [{directory:root},{file_path:root+'\\chat.sqlite'},{command:'cd "'+root+'" && dir'},{command:'type '+root+'\\queue.log'},{command:'dir '+root}])assert.equal(protectedClaudeAction(input,root),true,JSON.stringify(input));
  for(const input of [{directory:root+'2'},{file_path:root+'2\\notes.md'},{directory:root+'-old\\x'},{command:'dir '+root+'Backup'}])assert.equal(protectedClaudeAction(input,root),false,JSON.stringify(input));
});

test('Opus gets the fixed rules and memory block once per session, again only when it changes (Koan, 2026-10-08)',async()=>{
  const scrubber=new SecretScrubber(),base:any={model:'opus',scrubber,event:()=>{},signal:new AbortController().signal,mode:'default'},session:any=new (ClaudeSession as any)(base);
  const sent:any[]=[];session.initial=base;session.send=(m:any)=>sent.push(m);session.setMode=async()=>{};session.command=async()=>({});session.model='opus';
  let n=0;const run=(memory:string)=>{void session.submit({...base,turnId:'message-'+(n++),prompt:'Next',projectMemory:memory}).catch(()=>{});return new Promise(setImmediate);};
  await run('RULES+MEMORY v1');await run('RULES+MEMORY v1');await run('RULES+MEMORY v2');
  const blocks=sent.map(m=>m.message.content.length);
  assert.deepEqual(blocks,[2,1,2],'first turn and changed memory carry the block; an unchanged one does not');
});

test('a Claude model switch reuses the live session; other chats keep their idle sessions (Koan, 2026-10-08)',async()=>{
  const {NativeSessions}=await import('../app/native-sessions');
  const sessions:any=new NativeSessions({} as any,{} as any,()=>{});let closed=0;
  const live=(id:string)=>({id,sessionId:id,live:true,hasPendingWork:false,compatible:()=>true,close:async()=>{closed++;}});
  sessions.runtimes.set('a',{chatId:'chat-a',model:'opus',session:live('a')});sessions.runtimes.set('b',{chatId:'chat-b',model:'opus',session:live('b')});
  const picked=await sessions.acquire({id:'chat-a'},{sessionId:'a',model:'sonnet'},()=>{throw Error('no reseed expected');});
  assert.equal(picked.session.id,'a');assert.equal(sessions.runtimes.get('a').model,'sonnet');assert.equal(closed,0,'chat-b stays warm');
});
