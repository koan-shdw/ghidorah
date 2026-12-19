// The look every window takes from Settings › Appearance (Koan 2026-12-20): the theme, and gradient outlines and a
// gradient background, each on or off. Kept in this computer's storage; a change in one window reaches the others.
export const LOOK_KEYS=['theme','look-edges','look-wash'];
/** The theme and the two gradients onto this window's root, as saved. */
export function applyLook(){
 const root=document.documentElement;
 root.dataset.theme=localStorage.getItem('theme')||'dark';
 root.toggleAttribute('data-edges',localStorage.getItem('look-edges')==='1');
 root.toggleAttribute('data-wash',localStorage.getItem('look-wash')==='1');
}
/** The look now and whenever another window changes it; returns the stop. */
export function watchLook(){
 applyLook();
 const changed=(event:StorageEvent)=>{if(LOOK_KEYS.includes(event.key||''))applyLook();};
 addEventListener('storage',changed);return()=>removeEventListener('storage',changed);
}
