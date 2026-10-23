import type {Peer} from './features.ts';

export type ConnectionAction='connect'|'disconnect';
export function isConnectionAction(action:string):action is ConnectionAction{return action==='connect'||action==='disconnect'}
export function connectionConfirmed(peers:Peer[],address:string,action:ConnectionAction){
 const peer=peers.find(p=>p.address===address);
 return !!peer&&(action==='connect'?[1,9].includes(peer.state):peer.state===0);
}
// Only fresh read callbacks are accepted here. Never replay the original write.
// The deadline limits starting another read; an in-flight native read retains
// its own transport/queue timeout so it cannot be abandoned mid-frame.
export async function confirmConnection(options:{
 address:string;action:ConnectionAction;current:()=>boolean;read:()=>Promise<Peer[]>;
 sleep?:(ms:number)=>Promise<void>;now?:()=>number;
}):Promise<'confirmed'|'unconfirmed'|'cancelled'>{
 const now=options.now??Date.now,sleep=options.sleep??(ms=>new Promise(resolve=>setTimeout(resolve,ms)));
 const deadline=now()+20000;
 for(const delay of [1200,2500,5000]){
  if(!options.current())return 'cancelled';
  if(now()+delay>=deadline)break;
  await sleep(delay);
  if(!options.current())return 'cancelled';
  if(now()>=deadline)break;
  try{
   const peers=await options.read();
   if(!options.current())return 'cancelled';
   if(connectionConfirmed(peers,options.address,options.action))return 'confirmed';
  }catch{if(!options.current())return 'cancelled'}
 }
 return options.current()?'unconfirmed':'cancelled';
}
