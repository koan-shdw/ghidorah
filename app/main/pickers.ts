// pickers: moved out of app/main.ts unchanged (SPLIT-PLAN); module state stays in main.ts.
import {glinerLabels,ownPicks,parseGliner} from '../gliner';
import {JevDecision,JevSettings,JevState,decideGlide,decideJev,decideKev,glideEndpoint,jevEndpoint} from '../jev';
import {withLearning} from '../learning';
import {limitReset} from '../limit-pause';
import {claudeFirstCheck,gliner,health,jevKey,jevStatus,kevStatus,namespace,pickerKeyNames,pickerKeyStatus,pickerKeys,store} from '../main';
import {providerFor} from '../models';
import {decideNotDiamond,notDiamondEndpoint} from '../notdiamond';
import {PickerId,isPicker,picker} from '../pickers';
import {chatModel,standing,type Route} from '../routing';
import type {Chat,Turn} from '../types';
import {availableModels,connectedModels} from './models';

export function jevSettings():JevSettings{return store.all<any>('settings').find(row=>row.id==='jev')||{summaryModel:'deepseek-flash',confidence:0.7,timeoutMs:500};}
export function decisionEngine():PickerId{const engine=store.all<any>('settings').find(row=>row.id==='decision-engine')?.engine;return isPicker(engine)?engine:'jev';}
export function chatSelector(chat:Chat){const model=chat.selector;return model&&(chat.pool||[]).includes(model)&&availableModels().includes(model)?model:null;}
// A picker picks only when it is switched on (Koan 2026-12-24): it is off until he chooses one in Settings, and a row
// saved before the switch has none, so it is off there too. Off, the chat's own model answers (routing.ts, standing).
export function pickerOn(){return store.all<any>('settings').find(row=>row.id==='decision-engine')?.on===true;}
export function classifierActive(){return pickerOn()&&pickerConnected(decisionEngine());}
/** The last model that answered anywhere in the app. */
export function appLastModel():string|null{return store.all<{id:string;model?:string}>('settings').find(row=>row.id==='last-model')?.model||null;}
/** Who answers a chat's next message when he picks no model and no one picks for it: the one rule for sending
 * (context.ts, submitTurn), for the chip lit in the model row (snapshot.ts) and for the Room's model box (voices.ts).
 * It is routing.ts standing, with the two waits that come before another model is taken:
 * - Claude Code's first check of this run is still going: a chat on a Claude model stays on it and its message waits
 *   for the check, not sent to another model that would then be the chat's own.
 * - A limit with a reset ahead on the chat's or the app's model is a wait, not a model choice (Koan 2026-11-09), so it
 *   comes before the first model in the chat that can answer.
 * waits: the message is taken now and goes when its model can. Null: no model in the chat can answer. */
export function standingFor(chat:Chat,turns:Turn[],appPrevious:string|null=appLastModel(),ready=availableModels()):(Route&{waits?:boolean})|null{
  const pool=chat.pool||['deepseek-flash'],eligible=ready.filter(model=>pool.includes(model));
  const latest=chatModel(turns),previous=turns.findLast(turn=>turn.status==='completed'&&!turn.command&&!turn.contextSnapshot)?.model||null;
  const limited=(candidates:(string|null|undefined)[])=>candidates.find((model):model is string=>!!model&&pool.includes(model)&&limitReset(health.rows(),model)!==null);
  const own=[latest,previous].find((model):model is string=>!!model&&pool.includes(model));
  if(own&&claudeFirstCheck&&providerFor(own)==='claude-code'&&!ready.includes(own)&&connectedModels().includes(own))return {model:own,reason:'previous',waits:true};
  if(!eligible.length){const waits=limited([latest,previous,chat.model,...pool]);return waits?{model:waits,reason:'previous',waits:true}:null;}
  const answers=standing({eligible,latest,previous,appPrevious},false);if(answers)return answers;
  const waits=limited([latest,previous,chat.model,appPrevious,...pool]);
  if(waits)return {model:waits,reason:waits===appPrevious&&waits!==latest&&waits!==previous&&waits!==chat.model?'app-previous':'previous',waits:true};
  return standing({eligible,previous:null});
}
/** The model lit in a chat's model row and named in the Room: standingFor, when no picker and no model on select duty
 * picks for the chat. Null when one does, or when nothing can answer. world: what is the same for every chat, read
 * once when the lit model of every chat is wanted (snapshot.ts). */
export function standingWorld(){return {picks:classifierActive(),ready:availableModels(),appPrevious:appLastModel()};}
export function standingShown(chat:Chat,turns:Turn[],world=standingWorld()){return world.picks||chatSelector(chat)?null:standingFor(chat,turns,world.appPrevious,world.ready)?.model||null;}
// One reader per picker: its settings, whether it can answer, its status line, and its decide call.
export function pickerSettings(id:PickerId):JevSettings{return id==='jev'?jevSettings():store.all<any>('settings').find(row=>row.id===id)||{summaryModel:'deepseek-flash',confidence:0.7,timeoutMs:picker(id)!.timeoutMs};}
export function kevAddress():string|undefined{return store.all<any>('settings').find(row=>row.id==='kev')?.address;}
export function testUrl(name:string){return namespace.startsWith('Trismegistus/Test/')?process.env[name]:undefined;}
export function pickerConnected(id:PickerId){return id==='jev'?!!jevKey:id==='kev'?!!kevAddress():id==='gliner'?!!gliner?.state().installed:id in pickerKeyNames?!!pickerKeys[id]:false;}
export function pickerStatus(id:PickerId){return id==='jev'?jevStatus:id==='kev'?(kevAddress()?kevStatus||'Unverified':'Not set up'):id==='gliner'?gliner?.state().status||'Not installed':id in pickerKeyNames?(pickerKeys[id]?pickerKeyStatus[id]||'Key saved · checked on first use':'Add key'):'Not set up';}
export async function decidePick(id:PickerId,state:JevState,settings:JevSettings,signal:AbortSignal):Promise<JevDecision>{
  // GLiNER answers the main pick only, from the routing summary; Koan's own picks are kept as they are.
  if(id==='gliner'){const picks=ownPicks(state);if(picks)return picks;const labels=glinerLabels(state),result=await gliner.classify(withLearning(state.summary,state.history),labels.map(row=>row.label),settings.timeoutMs,signal);return parseGliner(result.result,labels,settings,result.elapsedMs);}
  if(id==='jev')return decideJev(jevUrl(),jevKey!,state,settings,signal);
  if(id==='kev'&&kevAddress())return decideKev(kevAddress()!,state,settings,signal);
  // Not Diamond answers the main pick only; Koan's own picks are kept as they are.
  if(id==='notdiamond'&&pickerKeys.notdiamond)return ownPicks(state)||decideNotDiamond(notDiamondEndpoint(testUrl('TRISMEGISTUS_TEST_NOTDIAMOND_URL')),pickerKeys.notdiamond,state,settings,signal);
  if(id==='glide'&&pickerKeys.glide)return decideGlide(glideEndpoint(testUrl('TRISMEGISTUS_TEST_GLIDE_URL')),pickerKeys.glide,state,settings,signal);
  throw Error(picker(id)!.short+' is not set up.');
}
export function jevUrl(){return jevEndpoint(namespace.startsWith('Trismegistus/Test/')?process.env.TRISMEGISTUS_TEST_JEV_URL:undefined);}
