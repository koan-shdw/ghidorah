// Waves while you dictate (2026-11-16): bars in the message box's bottom row, the last few seconds of your voice moving
// left, or a live line that is the box's top edge. Settings › Voice › Listening picks one; bars are the default. They
// replace the stop button's glow. The drawing is the waves mock-up's, fed the microphone's level.
// The line (Koan 2027-01-01, his pick 1 of mockups/pill-wave): it meets the box's outline where the two corners begin,
// the straight edge under it is painted over and the box's fill follows it, so the top of the box is what moves.
import React,{useEffect,useRef} from 'react';
import type {WaveStyle} from './listening';

function bar(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number){
 const r=Math.min(w/2,h/2);c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.fill();
}
/** Bars: one every 5 px, newest on the right, fading to the left. */
export function drawBars(c:CanvasRenderingContext2D,w:number,h:number,rows:number[]){
 const step=5,count=Math.floor(w/step);
 for(let i=0;i<count;i++){const value=rows[rows.length-1-i];if(value===undefined)break;const height=Math.max(2,Math.min(1,value*1.15)*h);c.globalAlpha=1-.75*(i/count);bar(c,w-(i+1)*step+1,(h-height)/2,3,height);}
 c.globalAlpha=1;
}

type Rgba=[number,number,number,number];
/** What the line needs to be the box's top edge: the colour under it (the box's fill), the colour over it (what is
 * behind the box), its own colour, and the outline's colour where its left and right ends meet it. */
export interface LineEdge {fill:string;back:string;ink:Rgba;left:Rgba;right:Rgba}
// EASE: how far from each end the line reaches its full height, and over which its colour and weight become the
// outline's. RISE: how far it rises and dips at the loudest. WEIGHT and INK: its thickness and strength away from the ends.
const EASE=40,RISE=13,WEIGHT=1.6,INK=.85;
const ease=(t:number)=>t<=0?0:t>=1?1:t*t*(3-2*t);
const paint=([r,g,b,a]:Rgba)=>'rgba('+Math.round(r)+','+Math.round(g)+','+Math.round(b)+','+a+')';
const clear=([r,g,b]:Rgba):Rgba=>[r,g,b,0];
const mix=(a:Rgba,b:Rgba,t:number)=>a.map((value,i)=>value+(b[i]-value)*t) as Rgba;
/** The line's height at every pixel across: a moving wave whose height follows the level, newest on the right, held
 * to the middle row at both ends. */
export function linePoints(w:number,h:number,fine:number[],now:number){
 const mid=h/2,reach=Math.max(1,Math.min(EASE,w/2)),points:number[]=[];
 for(let x=0;x<=w;x++){const index=fine.length-1-Math.floor((w-x)/2),value=index>=0?fine[index]:0;points.push(mid+Math.sin(x*.21-now*.011)*Math.min(1,value*1.1)*Math.min(RISE,mid-2)*ease(Math.min(x,w-x)/reach));}
 return points;
}
/** Line: the box's top edge, moving. The canvas's middle row lies on the outline's own row. */
export function drawLine(c:CanvasRenderingContext2D,w:number,h:number,fine:number[],now:number,edge:LineEdge){
 const mid=h/2,points=linePoints(w,h,fine,now),blend=Math.max(1,Math.min(EASE,w/2))/w;
 const wave=()=>{c.beginPath();points.forEach((y,x)=>{if(x)c.lineTo(x,y);else c.moveTo(x,y);});};
 // Under the line the box's fill, over it what is behind the box: the straight edge and whatever lay between it and
 // the line. Each reaches a pixel past the edge's row, so none of that row shows at a scale that splits a pixel.
 c.save();wave();c.lineTo(w,h);c.lineTo(0,h);c.closePath();c.clip();c.fillStyle=edge.fill;c.fillRect(0,0,w,mid+1.5);c.restore();
 c.save();wave();c.lineTo(w,0);c.lineTo(0,0);c.closePath();c.clip();c.fillStyle=edge.back;c.fillRect(0,mid-1.5,w,h);c.restore();
 // The stroke: the outline's colour and 1 px at the ends, the line's own colour and weight away from them.
 const across=(stops:[number,Rgba][])=>{const shade=c.createLinearGradient(0,0,w,0);for(const [at,colour] of stops)shade.addColorStop(at,paint(colour));return shade;};
 const full:Rgba=[edge.ink[0],edge.ink[1],edge.ink[2],INK];
 c.lineJoin='round';
 wave();c.lineWidth=1;c.strokeStyle=across([[0,edge.left],[blend,clear(edge.left)],[1-blend,clear(edge.right)],[1,edge.right]]);c.stroke();
 wave();c.lineWidth=WEIGHT;c.strokeStyle=across([[0,clear(edge.ink)],[blend,full],[1-blend,full],[1,clear(edge.ink)]]);c.stroke();
}
// A colour as numbers, whatever way the stylesheet wrote it.
let probe:CanvasRenderingContext2D|null=null;const seen=new Map<string,Rgba>();
function rgba(colour:string):Rgba{
 let value=seen.get(colour);if(value)return value;
 if(!probe){probe=document.createElement('canvas').getContext('2d',{willReadFrequently:true});if(probe)probe.canvas.width=probe.canvas.height=1;}
 if(!probe)return [0,0,0,0];
 probe.clearRect(0,0,1,1);probe.fillStyle='#000';probe.fillStyle=colour;probe.fillRect(0,0,1,1);
 const data=probe.getImageData(0,0,1,1).data;value=[data[0],data[1],data[2],data[3]/255];seen.set(colour,value);return value;
}
/** The colours around the line, read from the box the canvas lies on. The outline is the box's border colour, or with
 * Outlines on (themes.css: a 135 degree gradient from --edge-a to --edge-b over the whole box, its border transparent)
 * the gradient's colour at each end of the line. Behind the box is the first filled background above it. */
function lineEdge(element:HTMLCanvasElement):LineEdge{
 const box=element.parentElement,own=getComputedStyle(element),ink=rgba(own.color),token=(name:string)=>own.getPropertyValue(name).trim();
 let back='';for(let up=box?.parentElement;up&&!back;up=up.parentElement){const colour=getComputedStyle(up).backgroundColor;if(rgba(colour)[3]>0)back=colour;}
 const fill=token('--fill')||token('--surface'),line=box?rgba(getComputedStyle(box).borderTopColor):ink;
 if(!box||line[3]>0)return {fill,back:back||token('--bg'),ink,left:line,right:line};
 const a=rgba(token('--edge-a')),b=rgba(token('--edge-b')),span=box.offsetWidth+box.offsetHeight,x=element.offsetLeft+box.clientLeft;
 return {fill,back:back||token('--bg'),ink,left:mix(a,b,x/span),right:mix(a,b,(x+element.offsetWidth)/span)};
}

/** Shown while dictation records. `level` is the microphone's loudness, 0 to 1, from each block of sound. */
export function DictationWaves({style,level}:{style:WaveStyle;level:number}){
 const canvas=useRef<HTMLCanvasElement>(null),target=useRef(level);target.current=level;
 useEffect(()=>{
  let frame=0,frames=0,smooth=0,lastRow=0,lastFine=0,ink='',edge:LineEdge|null=null;const rows:number[]=[],fine:number[]=[];
  const draw=(now:number)=>{
   frame=requestAnimationFrame(draw);
   smooth+=(target.current-smooth)*.35;
   if(now-lastFine>=16){lastFine=now;fine.push(smooth);if(fine.length>900)fine.shift();}
   if(now-lastRow>=50){lastRow=now;rows.push(smooth);if(rows.length>400)rows.shift();}
   const element=canvas.current;if(!element)return;
   const ratio=devicePixelRatio||1,w=element.clientWidth,h=element.clientHeight;if(!w||!h)return;
   if(element.width!==Math.round(w*ratio)||element.height!==Math.round(h*ratio)){element.width=Math.round(w*ratio);element.height=Math.round(h*ratio);}
   const c=element.getContext('2d');if(!c)return;
   // The colours are the page's own, read twice a second, so they follow a theme change and the box's focus.
   if(frames++%30===0){ink=getComputedStyle(element).color;if(style==='line')edge=lineEdge(element);}
   c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,w,h);c.fillStyle=c.strokeStyle=ink;
   if(style==='bars')drawBars(c,w,h,rows);else if(edge)drawLine(c,w,h,fine,now,edge);
  };
  frame=requestAnimationFrame(draw);
  return ()=>cancelAnimationFrame(frame);
 },[style]);
 return <canvas ref={canvas} className={'dictation-waves '+style} data-waves={style} aria-hidden="true"/>;
}
