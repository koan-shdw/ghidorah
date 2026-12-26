import type {Turn} from './types';
export type Route={model:string;models?:string[];reason:'selected'|'previous'|'app-previous'|'first-available'|'jev'};
export type Standing={eligible:string[];latest?:string|null;previous:string|null;appPrevious?:string|null};
/** The model a chat's latest message went to: a message of his or one sent for him, not a command and not one the app
 * sent itself, nor the note a file restore leaves. A message that waited for a pick carries a placeholder until it is
 * routed, so one still waiting, or stopped before it got a model, does not count. */
export function chatModel(turns:Pick<Turn,'model'|'created'|'status'|'command'|'contextCommand'|'contextSnapshot'|'automatic'|'routePending'|'routeBy'|'text'>[]):string|null{
  const unrouted=(turn:typeof turns[number])=>turn.routePending||turn.status==='needs-model'||turn.status==='stopped'&&!!turn.routeBy&&!turn.text;
  // One pass, not a sort: this runs for every chat each time the app's state is sent to its windows.
  let last:typeof turns[number]|undefined;
  for(const turn of turns)if(!turn.command&&!turn.contextCommand&&!turn.contextSnapshot&&!turn.automatic&&!unrouted(turn)&&(!last||turn.created>=last.created))last=turn;
  return last?.model||null;
}
/** The model a chat talks to now, for work done on its behalf (/compact, the summary dialog's first choice): the one
 * it always uses, else the one picked for its next message, else the one its latest message went to, else `answers`
 * (who answers when no one picks). Null when the chat has none of these. A chat's own `model` field is only what it
 * was made with, and it sent every /compact to DeepSeek Flash (2026-12-26). */
export function talkingModel(chat:{lockedModel?:string|null;selectedModels?:string[];pool?:string[]},turns:Parameters<typeof chatModel>[0],answers?:string|null):string|null{
  const pool=chat.pool||[];
  return [chat.lockedModel,chat.selectedModels?.[0],chatModel(turns),answers].find((model):model is string=>!!model&&pool.includes(model))||null;
}
/** Who answers when no one picks, so a message never waits for a pick (Koan 2026-12-24). The chat's own model first:
 * the one its latest message went to, else the one that last answered in it. Then the last model used anywhere, then
 * (first) the first one in the chat that can answer. Null: none of them can. Main decides with it for every chat
 * (main/pickers.ts, standingFor) and the model row lights that chip, so what he sees is what answers. */
export function standing(input:Standing,first=true):Route|null{
  const own=[input.latest,input.previous].find(model=>!!model&&input.eligible.includes(model));
  if(own)return {model:own,reason:'previous'};
  if(input.appPrevious&&input.eligible.includes(input.appPrevious))return {model:input.appPrevious,reason:'app-previous'};
  return first&&input.eligible.length?{model:input.eligible[0],reason:'first-available'}:null;
}
export async function route(input:Standing&{selected:string[]},jev?:()=>Promise<string>):Promise<Route>{
  if(input.selected.length){
    if(input.selected.some(model=>!input.eligible.includes(model)))throw Error('The selected model is unavailable. Choose an available model.');
    const models=[...new Set(input.selected)];
    return {model:models[0],...(models.length>1?{models}:{}),reason:'selected'};
  }
  if(jev){try{const model=await jev();if(input.eligible.includes(model))return {model,reason:'jev'};}catch{/* Unavailable Jev uses the approved manual/previous-model path. */}}
  const model=standing(input);if(model)return model;
  throw Error('Select a connected model in the model row for the first reply.');
}
