import {t} from './i18n.ts';
import {formFor,type DeviceKind} from './catalog.ts';
export type Device = { id:string; name:string; kind:DeviceKind; connected:boolean };
export type Reading = { model:string; appearance?:{model_id:string;color_id:string}|null; firmware:string; battery:(number|null)[]; charging?:boolean|null; eq:number|null; presets:number[]; sampled:number };
export function chargingLabel(r?:Reading){return r?.charging===true?t('model.3104270344'):r?.charging===false?t('model.210316cb45'):t('model.01009efa11')}
export type Notice = { title:string; detail:string; kind:'connected'|'disconnected'|'low'; device_id?:string; device_kind?:string; event_id?:string; battery?:(number|null)[] };
export const lowThresholds=[10,15,20,25,30] as const;
export type LowThreshold=typeof lowThresholds[number];
export function isLowThreshold(value:unknown):value is LowThreshold {
 return lowThresholds.some(v=>v===value);
}
export type Preferences = {connected:boolean;disconnected:boolean;low:boolean;lowThreshold:LowThreshold;theme:'system'|'light'|'dark'};
export const defaults:Preferences = {connected:true,disconnected:true,low:true,lowThreshold:20,theme:'system'};
export function preferences(raw:string|null):Preferences {
 try{
  const p=JSON.parse(raw||'{}');
  return {
   connected:typeof p.connected==='boolean'?p.connected:defaults.connected,
   disconnected:typeof p.disconnected==='boolean'?p.disconnected:defaults.disconnected,
   low:typeof p.low==='boolean'?p.low:defaults.low,
   lowThreshold:isLowThreshold(p.lowThreshold)?p.lowThreshold:defaults.lowThreshold,
   theme:'system',
  };
 }catch{return {...defaults}}
}
export function capability(d:Device,r?:Reading) { return {anc:d.kind==='freeclip'?'unsupported':'unverified',eq: d.kind==='freeclip' && r?.model==='BTFT0017' && r.presets.length>0,read:true}; }
export class EventTracker {
 private previous:Map<string,Device>|null=null;
 private low=new Set<string>();
 private sequence=0;
 private session=`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
 private notifyInitial:boolean;
 constructor(notifyInitial=true){this.notifyInitial=notifyInitial}
 connections(devices:Device[],prefs:Preferences):Notice[] {
  const next=new Map(devices.map(d=>[d.id,d])); const out:Notice[]=[];
  if(this.previous||this.notifyInitial) for(const [id,d] of new Map([...(this.previous??[]),...next])) {
   const before:boolean=this.previous?.get(id)?.connected??false,after:boolean=next.get(id)?.connected??false;
   if(before!==after) {if(!after)this.low.delete(id); const kind=after?'connected':'disconnected';const label=formFor(d.kind)==='glasses'?t('model.e4919ea342'):t('model.1bc009fa87');if(prefs[kind])out.push({kind,title:t(after?'notice.connection':'notice.disconnection',{device:label}),detail:d.name,device_id:d.id,device_kind:d.kind,event_id:`${this.session}-${++this.sequence}`});}
  }
  this.previous=next;return out;
 }
 battery(d:Device,r:Reading,prefs:Preferences,now=Date.now()):Notice[] {
  if(!d.connected || now-r.sampled>60000)return [];
  const values=r.battery.filter((v):v is number=>v!==null && v>=0 && v<=100);
  if(!values.length)return []; const min=Math.min(...values);
  if(min>prefs.lowThreshold+5)this.low.delete(d.id);
  if(min<=prefs.lowThreshold&&!this.low.has(d.id)){this.low.add(d.id);return prefs.low?[{kind:'low',title:t('model.fc5f2bef9a'),detail:t('model.796e486893', {p0: d.name, p1: min}),device_id:d.id,device_kind:d.kind,battery:r.battery }]:[];}return [];
 }
}
