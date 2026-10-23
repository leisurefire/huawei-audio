import type {Device,Reading} from './model.ts';
export type DeviceEvent={sequence:number;id:string;model:string;sampled:number;battery:(number|null)[]|null;charging:boolean|null;anc:{mode:number;level:number}|null;in_ear:number|null;peers_changed:boolean};
export type EventBatch={cursor:number;events:DeviceEvent[]};
export function acceptsEvent(e:DeviceEvent,d:Device|undefined,connectedSince:number,now=Date.now()){
 return !!d?.connected&&['freeclip','studio'].includes(d.kind)&&e.id===d.id&&e.model===(d.kind==='studio'?'BTFM0001':'BTFT0017')&&e.sampled>=connectedSince&&e.sampled<=now&&now-e.sampled<=60000;
}
// Partial events never make older, unreported battery slots appear freshly read.
export function mergeBatteryEvent(r:Reading,e:DeviceEvent):Reading{
 if(e.model!==r.model||e.sampled<r.sampled)return r;
 const battery=r.battery.map((v,i)=>{const next=e.battery?.[i];return typeof next==='number'&&Number.isInteger(next)&&next>=0&&next<=100?next:v});
 const complete=r.battery.every((v,i)=>{const next=e.battery?.[i];return v===null||(typeof next==='number'&&Number.isInteger(next)&&next>=0&&next<=100)});
 return {...r,battery,charging:e.charging??r.charging,sampled:e.battery&&complete?e.sampled:r.sampled};
}
export function validAnc(a:DeviceEvent['anc']){return !!a&&Number.isInteger(a.mode)&&Number.isInteger(a.level)&&(a.mode===0||(a.mode===1&&a.level>=0&&a.level<=3)||(a.mode===2&&[1,2].includes(a.level)))}
