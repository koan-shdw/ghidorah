import {splitApiModel,apiModel,isApiProvider} from './api-catalog';
export function providerFor(model:string){
  const api=splitApiModel(model);if(api)return api.provider;
  if(/^deepseek-[a-zA-Z0-9.-]+$/.test(model))return 'deepseek';
  if(/^gpt-[a-zA-Z0-9.-]+$/.test(model))return 'openai-codex';
  if(/^claude-code:[a-zA-Z0-9._:-]+$/.test(model))return 'claude-code';
  throw Error('Unsupported model');
}
export function wireModel(model:string){return splitApiModel(model)?.model||model;}
export function appModel(provider:string,model:string){return isApiProvider(provider)?apiModel(provider,model):model;}
export function modelLabel(model:string,claudeModels?:{id:string;label:string}[]){return splitApiModel(model)?.model|| (model.startsWith('command:')?'Plugin · '+model.slice(8):claudeModels?.find(item=>item.id===model)?.label||(model==='deepseek-flash'?'DeepSeek':/^deepseek-/.test(model)?'DeepSeek '+model.slice(9).split('-').filter(Boolean).map(part=>part[0].toUpperCase()+part.slice(1)).join(' '):model.startsWith('claude-code:')?'Claude '+model.slice(12):model.replace(/^gpt/,'GPT').replace(/-(astra|sol|luna|terra)$/,(_,name:string)=>' '+name[0].toUpperCase()+name.slice(1))));}
/** An agent's model in short words. Claude Code reports the full id an agent resolved to
 * ("claude-haiku-4-5-20251001"), which reads as "Haiku 4.5"; any other id takes the label the chat shows. */
export function agentModelLabel(model:string,claudeModels?:{id:string;label:string}[]){
 const id=model.replace(/\[1m\]$/,''),now=/^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(id),old=/^claude-(\d+)(?:-(\d{1,2}))?-([a-z]+)(?:-\d{8})?$/.exec(id);
 const words=now?[now[1],now[2],now[3]]:old?[old[3],old[1],old[2]]:null;
 return words?words[0][0].toUpperCase()+words[0].slice(1)+' '+words[1]+(words[2]?'.'+words[2]:''):modelLabel(model,claudeModels);
}
// K3 and its point versions (k3, k3-256k, kimi-k3.1-pro), never K2-era names: the same rule as the engine's
// _KIMI_K3_SLUG_RE (hermes/agent/reasoning_effort.py), so the levels shown are the levels sent.
const kimiK3=/(?:^|[^a-z0-9])k3(?:[^a-z0-9]|$)/;
// Gemini 4, GLM 5.3 and 5.4, Mistral Large 4 and Qwen4 follow the engine's own tables (GEMINI4_*, GLM54_EFFORTS,
// MISTRAL_LARGE4_EFFORTS, QWEN4_EFFORTS in hermes/agent/reasoning_effort.py); tests/test_effort_levels_match.py holds the two together.
const three={low:'Low',medium:'Medium',high:'High'},four={...three,xhigh:'Extra high'};
const geminiEfforts=(model:string):Record<string,string>=>/:gemini-helium/.test(model)?{minimal:'Minimal',...four}:/:gemini-4-(?:neon|hydrogen)(?!.*live)/.test(model)?four:/:gemini-4-(?!.*live)/.test(model)||/gemini-3\.1-pro/.test(model)||/gemini-3.*flash/.test(model)?three:/gemini-3.*pro/.test(model)?{low:'Low',high:'High'}:{high:'On'};
export const modelEfforts=(model:string):Record<string,string>=>/^api:(?:gemini|vertex):/.test(model)?geminiEfforts(model):model.startsWith('api:kimi-coding:')?(kimiK3.test(model)?{low:'Low',high:'High',max:'Max'}:three):model.startsWith('api:zai:')?(/glm-5\.[34]/i.test(model)?{low:'Low',high:'High',max:'Max'}:/glm-5\.2/i.test(model)?{high:'High',max:'Max'}:{high:'On'}):/^api:xai(?:-oauth)?:/.test(model)?three:/^deepseek-/.test(model)?{none:'None',high:'High',max:'Max'}:/^api:mistral:mistral-large-(?:4|latest)/.test(model)?three:/^api:alibaba:qwen4/.test(model)?{low:'Low',high:'High',xhigh:'Extra high'}:four;
// Newest first within each supplier. Suppliers that report no release date fall back to the version
// number in the model name, then to the supplier's own order (GPT and Claude already rank newest first).
export function newestFirst<T extends {id:string;supplier:string;created:number|null}>(models:T[],label:(id:string)=>string){
 const version=(id:string)=>Number(/(?:^|[-:_/])(\d+(?:\.\d+)?)(?=$|[-._:/])/.exec(label(id).replace(/\s+/g,'-'))?.[1]||/(?:^|[-:_/])(\d+(?:\.\d+)?)(?=$|[-._:/])/.exec(id)?.[1]||0);
 return models.map((model,order)=>({model,order})).sort((a,b)=>a.model.supplier.localeCompare(b.model.supplier)||(b.model.created||0)-(a.model.created||0)||version(b.model.id)-version(a.model.id)||a.order-b.order).map(row=>row.model);
}
