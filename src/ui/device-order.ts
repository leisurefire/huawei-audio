/** One display order for the main device list and control-center history.
 * IDs that are temporarily absent stay in the saved order, so reconnecting or
 * discovering devices cannot silently undo a user's arrangement. */
export const deviceOrderStorageKey='device-order-v1';
export type DevicePlacement='before'|'after';
export type DeviceOrderMove={movedId:string;targetId:string;placement:DevicePlacement};

function validId(value:unknown):value is string {
 return typeof value==='string'&&value.length>0&&value.length<=256&&value.trim()===value&&!/[\u0000-\u001f\u007f]/.test(value);
}
function uniqueIds(values:readonly unknown[]):string[] {
 return [...new Set(values.filter(validId))];
}

export function loadDeviceOrder(raw:string|null):string[] {
 try{const value:unknown=JSON.parse(raw??'[]');return Array.isArray(value)?uniqueIds(value):[];}catch{return [];}
}

/** Unknown/new IDs retain their incoming relative order after all ranked IDs. */
export function orderedDevices<T extends {id:string}>(items:readonly T[],order:readonly string[]):T[] {
 const ranks=new Map(uniqueIds(order).map((id,index)=>[id,index]));
 const seen=new Set<string>();
 return items.filter(item=>{if(!validId(item.id)||seen.has(item.id))return false;seen.add(item.id);return true;})
  .map((item,index)=>({item,index,rank:ranks.get(item.id)??Infinity}))
  .sort((a,b)=>a.rank===b.rank?a.index-b.index:a.rank-b.rank).map(({item})=>item);
}

/** Move only one known device; invisible and temporarily absent IDs keep their
 * relative order. Supply the union of both surfaces in their fallback order. */
export function moveDevice(order:readonly string[],allKnownIds:readonly string[],movedId:string,targetId:string,placement:DevicePlacement):string[] {
 const previous=uniqueIds(order),known=uniqueIds(allKnownIds);
 if(movedId===targetId||!known.includes(movedId)||!known.includes(targetId)||!['before','after'].includes(placement))return previous;
 const next=uniqueIds([...previous,...known]).filter(id=>id!==movedId);
 const target=next.indexOf(targetId);
 next.splice(target+(placement==='after'?1:0),0,movedId);
 return next;
}
