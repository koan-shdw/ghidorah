// About you (Koan 2026-12-24, version 2 of the mockup): three questions, asked in setup and again from
// Settings › Memory. Each answer becomes one line of the memory every chat reads, in the user's own words where
// they wrote any, so no model is needed to save them.
export interface AboutYou {name:string;work:string;styles:string[]}
export const workStyles=[
 {id:'short',label:'Short, plain replies',line:'Likes replies short and plain, with the detail when asked.'},
 {id:'voice',label:'I talk by voice',line:'Often talks by voice and plays replies aloud.'},
 {id:'mockup',label:'A mockup before a visible change',line:'A visible change starts as a mockup to approve.'},
 {id:'steps',label:'Explain each step as you go',line:'Likes each step explained while the work goes on.'},
 {id:'one',label:'One question at a time',line:'Likes one question at a time.'},
] as const;
const plain=(text:unknown,limit:number)=>(typeof text==='string'?text:'').replace(/\s+/g,' ').trim().slice(0,limit);
/** The answers as they are kept: trimmed, one line each, and only the ways of working the app offers. */
export function aboutYouAnswers(value:any):AboutYou {
 const styles=Array.isArray(value?.styles)?value.styles:[];
 return {name:plain(value?.name,60),work:plain(value?.work,400),styles:workStyles.map(style=>style.id as string).filter(id=>styles.includes(id))};
}
/** The lines the answers save, in the order of the questions. An empty answer saves no line. */
export function aboutYouLines(value:any):string[] {
 const answers=aboutYouAnswers(value),work=answers.work.replace(/["“”]/g,'');
 return [...(answers.name?['Goes by '+answers.name.replace(/[.\s]+$/,'')+'.']:[]),...(work?['About their work, in their own words: “'+work+'”']:[]),...workStyles.filter(style=>answers.styles.includes(style.id)).map(style=>style.line as string)];
}
/** What changes in the saved lines when the questions are answered again: the lines the last answers saved go,
 *  where they are still there as saved, and the new ones are added. Lines from anywhere else stay. */
export function aboutYouChanges(before:string[],next:string[],saved:string[]){
 return [...before.filter(line=>!next.includes(line)&&saved.includes(line)).map(old=>({action:'remove' as const,old})),...next.filter(line=>!saved.includes(line)).map(content=>({action:'add' as const,content}))];
}
