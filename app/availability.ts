import type {Store} from './store';
import type {Snapshot} from './types';
import {providerFor} from './models';
import {isApiProvider} from './api-catalog';

export interface Availability {
 id:string;provider:string;key:string;scope:string;blocked:boolean;
 reason:'auth'|'credit'|'limit'|'model';resetAt:number|null;observedAt:number;
 /** Claude itself refused a message on this limit. A Claude limit row without it was set by the usage meter. */
 refused?:boolean;
 /** A Gemini limit Google did not name per day: how long this block waits (see `geminiLimit`). */
 wait?:number;
}
// Google refills the Gemini API's daily limits at midnight Pacific (aistudio.google.com/docs/rate-limits, read
// 2026-12-09). Read from the real zone, so summer time moves it with Pacific clocks.
const pacific=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'});
/** The Pacific wall clock at `at`, written as if it were UTC. */
function pacificWall(at:number){const part=Object.fromEntries(pacific.formatToParts(at).map(p=>[p.type,p.value]));return Date.UTC(+part.year,+part.month-1,+part.day,+part.hour,+part.minute,+part.second);}
/** The first Google daily refill (midnight Pacific) after `at`. */
export function googleRefill(at:number){
 const today=new Date(pacificWall(at)),midnight=Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate()+1);
 // The zone's offset, read at a first guess and again at the answer; summer time never changes at midnight.
 const offset=(instant:number)=>pacificWall(instant)-Math.floor(instant/1000)*1000,guess=midnight-offset(midnight);
 return midnight-offset(guess);
}
export function resetTime(value:unknown){const time=typeof value==='number'?value*1000:typeof value==='string'?Date.parse(value):NaN;return Number.isFinite(time)&&time>0&&time<=8.64e15?time:null;}
export function affects(row:Availability,model:string,provider=providerFor(model)){return row.provider===provider&&(row.scope==='account'||row.scope===model||(['opus','sonnet'].includes(row.scope)&&model.toLowerCase().includes(row.scope)));}
export function blockedFor(rows:Availability[],model:string,now=Date.now(),provider=providerFor(model)){
 return rows.find(row=>row.blocked&&affects(row,model,provider)&&!(row.reason==='limit'&&row.resetAt!==null&&row.resetAt<=now));
}
export function availabilityMessage(row:Availability){
 const reason={auth:'Sign in again',credit:'Credit exhausted',limit:'Usage limit reached',model:'Model unavailable for this account'}[row.reason];
 return reason+(row.resetAt&&row.resetAt>Date.now()?' · resets '+new Date(row.resetAt).toLocaleString():'');
}
// Model pill dot, fed by the 5-minute checks: green fine, amber limited or out of credit, red down, grey not checked yet.
export type Health='ok'|'limited'|'down'|'unknown';
export function healthOf(status:string|undefined,blocked?:Availability):Health{
 if(blocked)return blocked.reason==='credit'||blocked.reason==='limit'?'limited':'down';
 if(!status)return 'unknown';
 if(/^(connected|signed in)$/i.test(status))return 'ok';
 if(/limit|credit|exhausted/i.test(status))return 'limited';
 if(/not connected|sign in|signed out|authentication failed|denied|refresh failed|not installed/i.test(status))return 'down';
 return 'unknown';
}
export function modelStatus(state:Snapshot,model:string){
 // Signed out or model refused outranks out of credit, so the worst problem shows.
 const blocking=(state.availability||[]).filter(row=>blockedFor([row],model)),blocked=blocking.find(row=>row.reason==='auth'||row.reason==='model')||blocking[0],provider=providerFor(model);
 const status=blocked?availabilityMessage(blocked):provider==='deepseek'?state.providerStatus:provider==='claude-code'?state.claude?.status:provider==='openai-codex'?state.codex?.status:state.apiProviders?.find(row=>row.provider===provider)?.status;
 return {status,health:healthOf(status,blocked)};
}
export class AccountHealth {
 constructor(private store:Store){}
 // A Gemini limit saved before 2026-12-09 has no end and held until Retry: it ends at the first refill after it.
 rows(){return this.store.all<Availability>('availability').map(row=>row.provider==='gemini'&&row.reason==='limit'&&row.blocked&&row.resetAt===null?{...row,resetAt:googleRefill(row.observedAt)}:row);}
 observe(provider:string,key:string,reason:Availability['reason'],blocked:boolean,observedAt=Date.now(),resetAt:number|null=null,scope='account',refused=false,wait?:number){
  const id=provider+':'+key+':'+scope,previous=this.rows().find(row=>row.id===id);
  // A check started before a newer request failed cannot restore the account.
  if(previous&&previous.observedAt>observedAt)return;
  this.store.put('availability',{id,provider,key,scope,reason,blocked,observedAt,resetAt,...(blocked&&refused?{refused:true}:{}),...(blocked&&wait?{wait}:{})});
 }
 /** Google refused Gemini on a quota (backend/gemini_quota.py; per-minute limits never get here, the reply waits them
  * out). A limit Google names per day ends at its next refill. One it does not name waits Google's retry delay, at
  * least a minute, and twice as long at each new refusal the same Google day, never past the refill: a daily limit
  * costs about ten refused requests a day, a short one lifts soon (Koan 2026-12-09). */
 private geminiLimit(scope:string,surface:any){
  const now=Date.now(),refill=googleRefill(now);
  if(surface.window==='day'){this.observe('gemini','limit','limit',true,now,refill,scope);return;}
  const previous=this.rows().find(row=>row.id==='gemini:limit:'+scope),delay=Number(surface.retry_after)*1000;
  const again=previous?.blocked&&previous.wait&&googleRefill(previous.observedAt)===refill;
  const wait=again?previous!.wait!*2:Math.max(60000,Number.isFinite(delay)?delay:0);
  this.observe('gemini','limit','limit',true,now,Math.min(now+wait,refill),scope,false,wait);
 }
 clear(provider:string,keys:string[],observedAt:number,model?:string){
  for(const row of this.rows())if(row.provider===provider&&keys.includes(row.key)&&(!model||affects(row,model)))this.observe(provider,row.key,row.reason,false,observedAt,null,row.scope);
 }
 hermes(model:string,payload:any,provider=providerFor(model)){
  const surface=payload.error_surface;
  if(surface?.provider&&surface.provider!==provider)return;
  if(provider==='gemini'&&['model_quota_exhausted','quota_exhausted'].includes(surface?.code))this.geminiLimit(surface.code==='model_quota_exhausted'?model:'account',surface);
  else if(surface?.code==='model_quota_exhausted')this.observe(provider,'limit','limit',true,Date.now(),resetTime(surface.resets_at),model);
  else if(surface?.code==='quota_exhausted')this.observe(provider,'limit','limit',true,Date.now(),resetTime(surface.resets_at));
  else if(payload.billing&&!payload.billing.unverified||surface?.layer==='billing'&&surface.code!=='billing_unverified')this.observe(provider,'billing',provider==='deepseek'||isApiProvider(provider)&&provider!=='nous'&&!provider.endsWith('-oauth')?'credit':'limit',true,Date.now(),resetTime(surface?.resets_at));
  else if(surface?.layer==='auth')this.observe(provider,'auth','auth',true);
  // A Gemini reply a saved block stopped ends with that block's time: saving it again here would widen a one-model
  // block to every Gemini model.
  else if(surface?.code==='rate_limit'&&resetTime(surface.resets_at)!==null&&!(provider==='gemini'&&blockedFor(this.rows(),model,Date.now(),provider)))this.observe(provider,'limit','limit',true,Date.now(),resetTime(surface.resets_at));
  else if(['model_not_found','model_entitlement'].includes(surface?.code))this.observe(provider,'model','model',true,Date.now(),null,model);
 }
 claude(model:string,event:any,started:number){
  const info=event.type==='rate_limit_event'?event.rate_limit_info:null;
  if(info&&['allowed','allowed_warning','rejected'].includes(info.status)){
   const key=typeof info.rateLimitType==='string'?info.rateLimitType:'unknown';
   const scope=key==='seven_day_opus'?'opus':key==='seven_day_sonnet'?'sonnet':['five_hour','seven_day','seven_day_oauth_apps','overage'].includes(key)?'account':model;
   this.observe('claude-code','rate:'+key,'limit',info.status==='rejected',info.status==='rejected'?Date.now():started,resetTime(info.resetsAt),scope,info.status==='rejected');
   return true;
  }
  if(event.type==='assistant'&&['authentication_failed','oauth_org_not_allowed','billing_error','model_not_found'].includes(event.error)){
   const reason=event.error==='billing_error'?'limit':event.error==='model_not_found'?'model':'auth';
   this.observe('claude-code',reason==='limit'?'billing':reason,reason,true,Date.now(),null,reason==='model'?model:'account');
  }
  return false;
 }
 // The usage meter never holds a Claude message; only Claude's own refusal does (Koan 2026-11-14). Which limits an
 // account has is Claude's to say: Max has the 5-hour session limit, verified Ultra has none, and what the usage
 // answer carries for an account without one is not known here. Asking Claude is right on both. On an account at
 // its limit that costs one refused request, then the message waits for the reset as before.
 // A window with room lifts a refusal early; a full window leaves a refusal as it is and lifts a hold the meter of
 // an older version set. Usage credits switched on lift every Claude limit: Claude refuses again when they run out.
 claudeUsage(response:any,started:number){
  if(response?.rate_limits_available!==true)return;
  const limits=response.rate_limits||{};let globalAvailable=false;
  for(const key of ['five_hour','seven_day','seven_day_opus','seven_day_sonnet','seven_day_oauth_apps']){
   const value=limits[key];if(typeof value?.utilization!=='number'||!Number.isFinite(value.utilization)||value.utilization<0)continue;
   const scope=key==='seven_day_opus'?'opus':key==='seven_day_sonnet'?'sonnet':'account';
   if(value.utilization<100){this.observe('claude-code','rate:'+key,'limit',false,started,resetTime(value.resets_at),scope);if(scope==='account')globalAvailable=true;}
   else if(this.rows().some(row=>row.id==='claude-code:rate:'+key+':'+scope&&row.blocked&&!row.refused))this.observe('claude-code','rate:'+key,'limit',false,started,resetTime(value.resets_at),scope);
  }
  // A model's own weekly limit (Fable) comes as a named bucket; Claude's refusal on it names a limit type this app
  // does not know, so it was saved under the model and only its old reset lifted it. A bucket with room lifts it.
  for(const bucket of Array.isArray(limits.model_scoped)?limits.model_scoped:[]){
   const name=typeof bucket?.display_name==='string'?bucket.display_name.toLowerCase().split(/[^a-z0-9]+/).find((word:string)=>word.length>2&&word!=='claude'&&!/^\d/.test(word)):undefined;
   if(!name||typeof bucket.utilization!=='number'||!Number.isFinite(bucket.utilization)||bucket.utilization<0||bucket.utilization>=100)continue;
   for(const row of this.rows())if(row.provider==='claude-code'&&row.reason==='limit'&&row.blocked&&!['account','opus','sonnet'].includes(row.scope)&&row.scope.toLowerCase().includes(name))this.observe('claude-code',row.key,'limit',false,started,row.resetAt,row.scope);
  }
  this.clear('claude-code',['auth'],started);
  if(globalAvailable)this.clear('claude-code',['billing','limit'],started);
  const spend=limits.spend,credits=spend&&typeof spend==='object'?spend.enabled===true&&spend.spend_limit_reached!==true:limits.extra_usage?.is_enabled===true&&limits.extra_usage.spend_limit_reached!==true;
  if(credits)for(const row of this.rows())if(row.provider==='claude-code'&&row.reason==='limit'&&row.blocked)this.observe('claude-code',row.key,'limit',false,started,row.resetAt,row.scope);
 }
}
