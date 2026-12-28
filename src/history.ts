import {profileFor} from './catalog.ts';
import type {Device} from './model.ts';
export type KnownDevice=Device&{lastConnected:number};
export function loadHistory(raw:string|null):KnownDevice[]{
 try{const rows:unknown=JSON.parse(raw??'[]');if(!Array.isArray(rows))return [];
  return rows.filter((d):d is KnownDevice=>!!d&&typeof d==='object'&&/^[0-9A-F]{12}$/i.test(d.id)&&Number.isFinite(d.lastConnected)&&d.lastConnected>0&&typeof d.name==='string'&&!!profileFor(d.kind)?.names.some(n=>n.toLowerCase()===d.name.trim().toLowerCase()))
   .map(d=>({...d,id:d.id.toUpperCase(),connected:false})).sort((a,b)=>b.lastConnected-a.lastConnected).slice(0,32);
 }catch{return []}
}
export function rememberConnected(previous:KnownDevice[],devices:Device[],now=Date.now()):KnownDevice[]{
 const rows=new Map(previous.map(d=>[d.id,d]));
 for(const d of devices)if(d.connected)rows.set(d.id,{...d,lastConnected:now});
 return loadHistory(JSON.stringify([...rows.values()]));
}
export function panelDevices(devices:Device[]):Device[]{return devices.filter(d=>d.connected)}

/** Order affects the sidebar fallback. Ignore JSON property order, never device identity. */
export function sameInventory(previous:readonly Device[],next:readonly Device[]):boolean{
 return previous.length===next.length&&previous.every((d,index)=>{
  const other=next[index];
  return d.id===other.id&&d.kind===other.kind&&d.name===other.name&&d.connected===other.connected;
 });
}
