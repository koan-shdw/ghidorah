import {test} from 'node:test';
import assert from 'node:assert/strict';
import {agentBrief,agentFacts,agentLanes,agentState,askedTool,clock,plainPermission,toolsByTurn} from '../app/agent-facts';

const agent=(id:string,patch:any={}):any=>({id,chatId:'c',status:'running',created:0,usage:null,automatic:{kind:'agent',originTurnId:'origin',taskId:'t',description:'Recon'},...patch});

test('an agent\'s brief is the prompt of the Agent call that started it',()=>{
 const tools:any[]=[
  {id:'origin:toolu_1',turnId:'origin',name:'Agent',args:{description:'Recon',prompt:' Read the source and report. '},status:'completed',result:null},
  {id:'origin:toolu_2',turnId:'origin',name:'Agent',args:{description:'Review',prompt:'Review the plan.'},status:'completed',result:null},
  {id:'origin:toolu_3',turnId:'origin',name:'Read',args:{file_path:'a.md',prompt:'not a brief'},status:'completed',result:null},
 ];
 assert.equal(agentBrief(agent('a',{automatic:{kind:'agent',originTurnId:'origin',taskId:'t',description:'Review',toolId:'toolu_2'}}),tools),'Review the plan.');
 // An agent saved before the call's id was kept: matched by description, when exactly one call has it.
 assert.equal(agentBrief(agent('a'),tools),'Read the source and report.');
 assert.equal(agentBrief(agent('a'),[...tools,{...tools[0],id:'origin:toolu_4'}]),'');
 assert.equal(agentBrief(agent('a',{automatic:{kind:'agent',originTurnId:'origin',taskId:'t',description:'Recon',toolId:'gone'}}),tools),'');
 assert.equal(agentBrief({} as any,tools),'');
 // The arguments may be kept as text.
 assert.equal(agentBrief(agent('a',{automatic:{kind:'agent',originTurnId:'o2',taskId:'t',toolId:'x'}}),[{id:'o2:x',turnId:'o2',name:'Agent',args:JSON.stringify({prompt:'As text'}),status:'completed',result:null}] as any),'As text');
});
test('an agent\'s facts: its steps without bookkeeping, the files it wrote, its checklist and its tokens',()=>{
 const own:any[]=[
  {id:'1',turnId:'a',name:'Read',args:{file_path:'docs/PLAN.md'},status:'completed',result:null},
  {id:'2',turnId:'a',name:'TodoWrite',args:{todos:[{content:'Map the source',status:'completed'},{content:'Write the report',status:'in_progress'},{content:'Dropped',status:'cancelled'}]},status:'completed',result:null},
  {id:'3',turnId:'a',name:'Write',args:{file_path:'notes/RECON.md',content:'x'},status:'completed',result:null},
  {id:'4',turnId:'a',name:'Edit',args:{file_path:'notes/RECON.md',old_string:'x',new_string:'y'},status:'completed',result:null},
  {id:'5',turnId:'a',name:'Write',args:{file_path:'notes/DRAFT.md',content:'x'},status:'running',result:null},
  {id:'6',turnId:'a',name:'Write',args:{file_path:'notes/NO.md',content:'x'},status:'failed',result:null},
 ];
 const facts=agentFacts(agent('a',{usage:{native_task_usage:{total_tokens:48213}}}),own);
 assert.deepEqual(facts.steps.map(tool=>tool.id),['1','3','4','5','6']);
 assert.deepEqual(facts.files,['notes/RECON.md']);
 assert.deepEqual(facts.list.map(item=>item.content),['Map the source','Write the report']);
 assert.equal(facts.done,1);assert.equal(facts.tokens,48213);
 const none=agentFacts(agent('b'),[]);
 assert.deepEqual([none.steps,none.files,none.list,none.done,none.tokens],[[],[],[],0,null]);
});
test('where an agent stands, and which permissions take Allow or Deny where they are named',()=>{
 assert.equal(agentState({status:'running'}),'running');assert.equal(agentState({status:'waiting'},true),'ask');assert.equal(agentState({status:'stopping'}),'running');
 assert.equal(agentState({status:'completed'},true),'done');assert.equal(agentState({status:'stopped'}),'stopped');assert.equal(agentState({status:'interrupted'}),'failed');assert.equal(agentState({status:'failed'}),'failed');
 assert.equal(plainPermission({method:'approval',params:{description:'Write\n{}'}}),true);
 assert.equal(plainPermission({method:'clarify',params:{question:'Which?'}}),false);
 assert.equal(plainPermission({method:'project-trust',params:{}}),false);
 assert.equal(plainPermission({method:'approval',params:{plan:'# Plan'}}),false);
 assert.equal(plainPermission({method:'approval',params:{screenApp:'Chrome'}}),false);
 assert.equal(plainPermission({method:'approval',params:{},waiting:'Waiting for the other window'}),false);
 const asked=askedTool({params:{description:'Write\n'+JSON.stringify({file_path:'notes/RECON.md',content:'# Recon'})}});
 assert.deepEqual([asked.name,asked.args.file_path,asked.status],['Write','notes/RECON.md','pending']);
 assert.deepEqual([askedTool({params:{description:'Odd\nnot json'}}).name,askedTool({params:{}}).name],['Odd','Tool']);
});
test('time on a clock',()=>{
 assert.equal(clock(0),'0:00');assert.equal(clock(42900),'0:42');assert.equal(clock(252000),'4:12');assert.equal(clock(3909000),'1:05:09');assert.equal(clock(-5),'0:00');
});
test('tool calls are gathered by turn, only for the turns asked for',()=>{
 const tools:any[]=[{id:'1',turnId:'a'},{id:'2',turnId:'b'},{id:'3',turnId:'a'},{id:'4',turnId:'z'}],by=toolsByTurn(tools,['a','b','c']);
 assert.deepEqual([...by.keys()],['a','b','c']);assert.deepEqual(by.get('a')!.map(tool=>tool.id),['1','3']);assert.deepEqual(by.get('c'),[]);
 assert.equal(toolsByTurn(tools,[]).size,0);
});
test('the agents share one time line: each lane is as long as it ran, and a waiting one shows where it began to wait',()=>{
 const agents=[agent('b',{created:50000,status:'waiting',stageSince:150000}),agent('a',{created:0,status:'running'}),agent('d',{created:20000,status:'completed',finished:120000})];
 const tools=new Map<string,any[]>([['a',[{id:'1',turnId:'a',name:'Read',args:{},status:'completed',started:100000},{id:'2',turnId:'a',name:'TodoWrite',args:{},status:'completed',started:110000},{id:'3',turnId:'a',name:'Read',args:{},status:'running'}]]]);
 const {lanes,span}=agentLanes(agents,tools,new Set(['b']),200000);
 assert.equal(span,200000);assert.deepEqual(lanes.map(lane=>lane.id),['a','d','b']);
 assert.deepEqual([lanes[0].from,lanes[0].width,lanes[0].state,lanes[0].marks],[0,100,'running',[50]]);
 assert.deepEqual([lanes[1].from,lanes[1].width,lanes[1].state,lanes[1].wait],[10,50,'done',undefined]);
 assert.deepEqual([lanes[2].from,lanes[2].width,lanes[2].state,lanes[2].wait],[25,50,'ask',{from:75,width:25}]);
 // All ended: the line ends at the last end, and nothing divides by nothing.
 assert.equal(agentLanes([agent('x',{created:1000,status:'completed',finished:61000})],new Map(),new Set(),999999).span,60000);
 assert.deepEqual(agentLanes([],new Map(),new Set(),5),{lanes:[],span:0});
});
