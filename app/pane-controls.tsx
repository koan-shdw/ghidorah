import React,{createContext,useContext,useEffect,useState} from 'react';
import {Button,Dialog,Menu,type MenuItem} from './kit';
import {allPaneIds,findGroupOfPane,movePane,setActivePane,type LayoutNode,type GroupNode,type DropPosition} from './pane-tree';

// One bar per pane (Koan's pick 2026-12-25: the strip of drag dots above every pane did nothing a pane's own bar
// could not). A pane's own bar is its handle: it is dragged to a split or a tab, and its menu holds Move this pane
// and Open in its own window. The strip of tabs is drawn only where panes are stacked as tabs, to switch between them.
export interface PaneControl {id:string;
 /** Other panes are open beside this one: there is somewhere to move it. */many:boolean;
 drag:(event:React.DragEvent,id:string)=>void;arrange:(id:string)=>void;popOut?:(id:string)=>void}
export const PaneContext=createContext<PaneControl|null>(null);
/** For a pane's own bar. `handle` is spread on the bar; `items` go in its menu. Both are empty outside the main
 * window's panes and while the pane is the only one. */
export function usePaneBar():{handle:React.HTMLAttributes<HTMLElement>&{'data-pane-handle'?:string};items:MenuItem[]}{
 const pane=useContext(PaneContext);
 if(!pane?.many)return {handle:{},items:[]};
 return {handle:{draggable:true,'data-pane-handle':pane.id,onDragStart:event=>pane.drag(event,pane.id)},
  items:[{label:'Move this pane…',icon:'swap',title:'Or drag its bar to a split or a tab',action:()=>pane.arrange(pane.id)},...(pane.popOut?[{label:'Open in its own window',icon:'popout',action:()=>pane.popOut!(pane.id)} as MenuItem]:[])]};
}
/** A pane's own bar, as its handle. Outside the main window's panes it is a plain header. */
export function PaneHeader(props:React.HTMLAttributes<HTMLElement>){const {handle}=usePaneBar();return <header {...props} {...handle}/>;}
/** A piece drawn from one pane's code but shown in another pane (a detached Workspace tool) names its own pane. */
export function PaneScope({id,children}:{id:string;children:React.ReactNode}){
 const pane=useContext(PaneContext);
 return pane?<PaneContext.Provider value={{...pane,id}}>{children}</PaneContext.Provider>:<>{children}</>;
}
/** The pane's menu as a button, for a bar that has no menu of its own. Nothing while the pane has no moves. */
export function PaneMore({className}:{className?:string}){
 const {items}=usePaneBar(),[menu,setMenu]=useState<{x:number;y:number}|null>(null);
 if(!items.length)return null;
 return <><Button iconOnly icon="more" className={className} aria-label="Pane menu" title="Move this pane · Open in its own window" aria-haspopup="menu" aria-expanded={!!menu} onClick={event=>{const box=event.currentTarget.getBoundingClientRect();setMenu(menu?null:{x:box.left,y:box.bottom+4});}}/>
  {menu&&<Menu x={menu.x} y={menu.y} label="Pane menu" items={items.map(item=>({...item,action:()=>{setMenu(null);item.action?.();}}))} close={()=>setMenu(null)}/>}</>;
}

/** Moves a pane beside another or into its tabs, by keyboard: what dragging its bar does. */
export function ArrangeDialog({id,tree,title,change,hidden=[],close}:{id:string;tree:LayoutNode;title:(id:string)=>string;change:(tree:LayoutNode)=>void;hidden?:string[];close:()=>void}){
 const others=allPaneIds(tree).filter(pane=>pane!==id&&!hidden.includes(pane)),[target,setTarget]=useState(others[0]||''),[position,setPosition]=useState<DropPosition>('right');
 useEffect(()=>{if(!others.includes(target))setTarget(others[0]||'');},[others.join('|')]);
 function move(){const group=findGroupOfPane(tree,target);if(!group)return;const next=movePane(tree,id,{groupId:group.id,pos:position});if(next)change(next);close();}
 return <Dialog label="Arrange pane" className="pane-arrangement" size="sm" closeLabel="Close arrange pane" onClose={close} footer={<><Button variant="outline" onClick={close}>Cancel</Button><Button variant="primary" disabled={!others.includes(target)} onClick={move}>Move pane</Button></>}><h3>{title(id)}</h3><label>Move beside<select aria-label="Target pane" value={target} onChange={event=>setTarget(event.target.value)}>{others.map(pane=><option key={pane} value={pane}>{title(pane)}</option>)}</select></label><label>Position<select aria-label="Pane position" value={position} onChange={event=>setPosition(event.target.value as DropPosition)}>{Object.entries({left:'Left',right:'Right',top:'Above',bottom:'Below',center:'As a tab'}).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label></Dialog>;
}

/** The tabs of panes stacked in one place: a click or an arrow key shows another, and a tab is dragged out to a split. */
export function PaneTabs({node,tree,title,change,drag,arrange,popOut}:{node:GroupNode;tree:LayoutNode;title:(id:string)=>string;change:(tree:LayoutNode)=>void;drag:(event:React.DragEvent,id:string)=>void;arrange:(id:string)=>void;popOut?:(id:string)=>void}){
 const id=node.active;
 return <div className="pane-tabs" role="tablist" aria-label="Pane tabs">
  {node.panes.map(pane=><button key={pane} className="pane-handle" draggable onDragStart={event=>drag(event,pane)} role="tab" aria-selected={pane===id} tabIndex={pane===id?0:-1} aria-label={title(pane)} title={'Drag '+title(pane)+' to a split or tab'} onClick={()=>change(setActivePane(tree,node.id,pane))} onKeyDown={event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const index=node.panes.indexOf(pane),next=node.panes[event.key==='Home'?0:event.key==='End'?node.panes.length-1:(index+(event.key==='ArrowLeft'?-1:1)+node.panes.length)%node.panes.length];change(setActivePane(tree,node.id,next));(event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('.pane-handle')[node.panes.indexOf(next)])?.focus();}}}><span>{title(pane)}</span></button>)}
  <button aria-label={'Arrange '+title(id)} title="Move this pane with the keyboard" onClick={()=>arrange(id)}>▦</button>
  {popOut&&id!=='workspace'&&!id.startsWith('workspace:')&&<button aria-label={'Pop out pane: '+title(id)} onClick={()=>popOut(id)}>↗</button>}
 </div>;
}

// Capture immediately before React removes old layout parents, then restore only
// a surviving control. Reparenting must not drop typing between focus and input.
export class PaneFocus extends React.Component<{children:React.ReactNode}> {
 private root=React.createRef<HTMLDivElement>();
 getSnapshotBeforeUpdate(){const active=document.activeElement;return active instanceof HTMLElement&&this.root.current?.contains(active)?active:null;}
 componentDidUpdate(_props:unknown,_state:unknown,active:HTMLElement|null){if(active?.isConnected&&document.activeElement!==active)active.focus({preventScroll:true});}
 render(){return <div ref={this.root} className="pane-shell">{this.props.children}</div>;}
}
