// THE MENU GRAMMAR (Koan 2026-12-19; Video Dancer's grammar of 12-17 with a header and a quick strip, his pick: V3 of
// the mockups). Every right-click menu is built to it, in this app and the others, so they read as one system.
//
//   ORDER, top to bottom, a line between bands, an empty band gone:
//     1. the on/off switches of the thing (pin, unread, keep, mute): the quick strip under the header
//     2. change it (rename, open in, model, voice)
//     3. make from it / send it (fork, export, copy, open in the browser)
//     4. organise (folders, apps, order, seats) ▸
//     5. archive, then delete: delete always last, always red
//   HEADER: what was right-clicked: its mark, its name, where it lives and its state. Several picked: how many, and Clear.
//   ROW: icon · words · key. One icon, one meaning (the bin is delete, the eye is show/hide, models is models). A tick
//     sits in the icon column. The key is the letter that works while the menu is open; numbered rows run in order.
//   WORDS: sentence case. "…" only when a box opens and asks. A switch says what the click will do ("Pin" / "Unpin").
//     "Remove" takes a thing out of a place and leaves it whole; "delete" means gone. The reason goes in the title.
//   SEVERAL PICKED: the menu acts on all of them and says how many ("Pin 3 chats").
//   NO DEAD ROWS: a row that never applies is left out; one that cannot run now is greyed with the reason in its title.
//   About a dozen rows at most before a ▸; nothing scrolls. The ⋯ button opens the same menu as a right-click.
import type {MenuItem} from './kit';

type Maybe=MenuItem|false|null|undefined;
const live=(rows:Maybe[])=>rows.filter((row):row is MenuItem=>!!row);

/** The bands of a menu in their order: empty ones vanish, a line between the rest. */
export function bands(...groups:Maybe[][]):MenuItem[]{
 const out:MenuItem[]=[];
 for(const group of groups){const rows=live(group);if(!rows.length)continue;out.push(...rows.map((row,index)=>({...row,separator:index===0&&out.length>0})));}
 return out;
}
/** The quick strip: the switches that can run, as given. */
export const switches=(...rows:Maybe[])=>live(rows);
