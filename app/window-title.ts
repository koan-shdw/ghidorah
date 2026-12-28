// The name a window carries in the taskbar and Alt-Tab: its chat, model job, agent or tool. Every window loads
// index.html, whose title is Ghidorah, so until 2026-12-28 every chat window was named Ghidorah and none followed
// a rename. The Room names itself the same way (room-window.tsx).
import {useEffect} from 'react';

export function useWindowTitle(title:string|false|undefined){useEffect(()=>{if(title)document.title=title;},[title]);}
