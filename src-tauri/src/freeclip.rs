//! Independent capability probing; wire facts reviewed against fixed upstream sources.
use crate::bluetooth::{eligible, identity, Session};
use crate::protocol::{self, Fields};
use serde::Serialize;
#[derive(Clone, Serialize)]
pub struct Setting { pub key:String, pub value:Option<u8>, pub options:Vec<u8>, pub raw:Fields, pub error:Option<String> }
#[derive(Clone, Serialize,PartialEq,Debug)]
pub struct Peer {pub address:String,pub name:String,pub state:u8,pub preferred:Option<u8>,pub auto_connect:Option<u8>}
#[derive(Clone, Serialize)]
pub struct Features {pub settings:Vec<Setting>,pub peers:Vec<Peer>,pub peers_error:Option<String>}
#[derive(Clone,Serialize)]
pub struct Observed {pub command:String,pub fields:Fields,pub in_ear:Option<u8>}
pub fn observe(id:&str)->Result<Vec<Observed>,String>{
 let s=session(id)?;let end=std::time::Instant::now()+std::time::Duration::from_secs(8);let mut out=vec![];
 while std::time::Instant::now()<end&&out.len()<64{
  match s.next_event(end){Ok(Some((cmd,fields)))=>{if [[1,0x27],[0x2b,3],[0x2b,0x36]].contains(&cmd){let in_ear=if cmd==[0x2b,3]{byte(&fields,8).or_else(||byte(&fields,9))}else{None};out.push(Observed{command:format!("{:02X}{:02X}",cmd[0],cmd[1]),fields,in_ear})}},Ok(None)=>break,Err(e)=>return Err(format!("观察通道异常（此前收到 {} 条有效事件）；{e}",out.len()))}
 }Ok(out)
}
struct Spec {key:&'static str,read:[u8;2],write:[u8;2],tag:u8,write_tag:u8,tags:&'static [u8],boolean:bool}
fn specs()->Vec<Spec>{
 let mut out=vec![];
 for (key,read,write,tag,write_tag,tags,boolean) in [
 ("auto_pause",[0x2b,0x11],[0x2b,0x10],1,1,&[1][..],true),
 ("dual_enabled",[0x2b,0x2f],[0x2b,0x2e],1,1,&[1][..],true),
 ("low_latency",[0x2b,0x6c],[0x2b,0x6c],2,1,&[2][..],true),
 ("quality",[0x2b,0xa3],[0x2b,0xa2],2,1,&[1][..],true),
 ] {out.push(Spec{key,read,write,tag,write_tag,tags,boolean})}
 for (prefix,read,write) in [("double",[1,0x20],[1,0x1f]),("triple",[1,0x26],[1,0x25]),("long",[0x2b,0x17],[0x2b,0x16])] {
  for (side,tag) in [("left",1),("right",2)] {let key=match (prefix,side){("double","left")=>"double_left",("double",_)=>"double_right",("triple","left")=>"triple_left",("triple",_)=>"triple_right",("long","left")=>"long_left",_=>"long_right"};out.push(Spec{key,read,write,tag,write_tag:tag,tags:&[1,2,3,4],boolean:false});}
 }
 out.push(Spec{key:"swipe",read:[0x2b,0x1f],write:[0x2b,0x1e],tag:1,write_tag:1,tags:&[1,2],boolean:false});
 out
}
fn byte(f:&Fields,t:u8)->Option<u8>{f.get(&t).filter(|v|v.len()==1).map(|v|v[0])}
fn decode(s:&Spec,raw:Fields)->Setting {
 if s.key=="swipe" {
  let left=byte(&raw,1);let right=byte(&raw,2);
  let valid=left==right&&left.is_some_and(|v|[0,255].contains(&v));
  return Setting{key:s.key.into(),value:if valid{left}else{None},options:if valid{vec![0,255]}else{vec![]},raw,error:if valid{None}else{Some("左右滑动状态缺失、不一致或未知；不开放统一写入".into())}};
 }
 let value=byte(&raw,s.tag);
 let mut options=if s.boolean && value.is_some_and(|v|v<=1){vec![0,1]}else if !s.boolean {raw.get(&3).cloned().unwrap_or_default()}else{vec![]};
 // First-generation long-tap semantics remain unverified.
 if s.key.starts_with("long"){options.clear()}
 if s.key.starts_with("double")||s.key.starts_with("triple"){options.retain(|v|[0,1,2,7,255].contains(v))}
 options.sort_unstable();options.dedup();
 // A known restorable starting value is required before allowing a change.
 if value.is_none()||!value.is_some_and(|v|options.contains(&v)){options.clear()}
 let error=if value.is_none(){Some("设备未返回有效状态；不开放写入".into())}else if options.is_empty(){Some("只读：当前动作或写入语义尚未验证".into())}else{None};
 Setting{key:s.key.into(),value,options,raw,error}
}
fn session(id:&str)->Result<Session,String>{eligible(id)?;let s=Session::open(id)?;identity(&s)?;Ok(s)}
enum ProbeError { Channel(String), Query(String) }
fn probe_settings(mut query:impl FnMut(&Spec)->Result<Fields,ProbeError>)->(Vec<Setting>,Option<String>){
 let mut settings=vec![];let mut previous:Option<([u8;2],Result<Fields,String>)>=None;let mut stopped=None;
 for spec in specs(){
  let result=if let Some(reason)=&stopped{Err(format!("未执行：基础控制通道失败；{reason}"))}else if let Some((_,result))=previous.as_ref().filter(|(cmd,_)|*cmd==spec.read){result.clone()}else{match query(&spec){Ok(f)=>Ok(f),Err(ProbeError::Query(e))=>Err(e),Err(ProbeError::Channel(e))=>{stopped=Some(e.clone());Err(e)}}};
  previous=Some((spec.read,result.clone()));
  settings.push(match result{Ok(raw)=>decode(&spec,raw),Err(e)=>Setting{key:spec.key.into(),value:None,options:vec![],raw:Fields::new(),error:Some(e)}});
 }
 (settings,stopped)
}
pub fn probe(id:&str)->Result<Features,String>{
 let mut link=None;
 let (settings,stopped)=probe_settings(|spec|{
  if link.is_none(){link=Some(session(id).map_err(ProbeError::Channel)?);}
  let reply=link.as_ref().unwrap().read(spec.read,spec.tags);
  if reply.is_err(){link=None}
  reply.map_err(ProbeError::Query)
 });
 let (peers,peers_error)=if let Some(e)=stopped{(vec![],Some(format!("已停止探测：{e}；请先只读刷新电量检查基础通道")))}else{match link.map(Ok).unwrap_or_else(||session(id)).and_then(peers_from_session){Ok(p)=>(p,None),Err(e)=>(vec![],Some(e))}};
 Ok(Features{settings,peers,peers_error})
}
pub fn set(id:&str,key:&str,value:u8)->Result<Setting,String>{
 let spec=specs().into_iter().find(|s|s.key==key).ok_or("未知设置")?;
 let s=session(id)?;let before=decode(&spec,s.read(spec.read,spec.tags)?);
 let Some(frame)=plan_setting(&spec,&before,value)? else{return Ok(before)};
 let original=before.value;
 let sent=s.send(&frame);
 confirm_once(||sent,||crate::bluetooth::readback(s,spec.read!=spec.write,||session(id),|s|Ok(decode(&spec,s.read(spec.read,spec.tags)?))),|after|after.value==Some(value))
 .map_err(|e|format!("{e}；原值 {original:?}，目标 {value}"))
}
fn plan_setting(spec:&Spec,before:&Setting,value:u8)->Result<Option<Vec<u8>>,String>{
 if before.error.is_some()||!before.value.is_some_and(|v|before.options.contains(&v))||!before.options.contains(&value){return Err("该选项或原值尚未确认可写，本次未发送写入".into())}
 if before.value==Some(value){return Ok(None)}
 let fields=if spec.key=="swipe"{vec![(1,vec![value]),(2,vec![value])]}else{vec![(spec.write_tag,vec![value])]};
 Ok(Some(protocol::frame(spec.write,&fields)))
}
// Never replay a write or read back on its possibly damaged socket. A send failure
// can mean partial delivery; neither ACK nor a local cache proves the new state.
fn confirm_once<T>(write:impl FnOnce()->Result<(),String>,readback:impl FnOnce()->Result<T,String>,matches:impl FnOnce(&T)->bool)->Result<T,String>{
 write().map_err(|e|format!("写入结果未知，可能已生效；请只读刷新，不要重复写入；{e}"))?;
 let after=readback().map_err(|e|format!("写入后回读失败，结果未知，可能已生效；请只读刷新；{e}"))?;
 if !matches(&after){return Err("回读与目标不一致，结果未确认；请只读刷新，不自动重试或回滚".into())}Ok(after)
}
pub fn peers(id:&str)->Result<Vec<Peer>,String>{
 peers_from_session(session(id)?)
}
pub(crate) fn peers_from_session(s:Session)->Result<Vec<Peer>,String>{
 let listing=peer_listing_from_session(s)?;
 if !listing.complete{return Err("设备列表不完整，请只读刷新".into())}Ok(listing.peers)
}
#[derive(Serialize)]pub struct PeerListing{pub peers:Vec<Peer>,pub complete:bool,pub reported_count:u8,pub notice:Option<String>}
pub(crate) fn peer_listing_from_session(s:Session)->Result<PeerListing,String>{
 s.send(&protocol::query([0x2b,0x31],&[1]))?;let mut rows=PeerRows::default();
 let end=std::time::Instant::now()+std::time::Duration::from_secs(5);
 for _ in 0..96 {
  // An idle boundary can retain valid rows, but never proves absent peers were unpaired.
  // Broken/partial frames still propagate as errors through next_event.
  let Some((cmd,f))=s.next_event(end)? else{return rows.finish()};
  if cmd!=[0x2b,0x31]{continue}
  crate::transport_trace::record("peer-row",format!("count={:?}, index={:?}, state={:?}, addressBytes={:?}",byte(&f,2),byte(&f,3),byte(&f,5),f.get(&4).map(Vec::len)));
  if rows.push(f)?{return rows.finish()}
 }
 Err("设备枚举响应过多，请只读刷新".into())
}
#[derive(Default)]struct PeerRows{count:Option<u8>,items:std::collections::BTreeMap<u8,Peer>}
impl PeerRows{
 fn finish(self)->Result<PeerListing,String>{
  let reported_count=self.count.ok_or("耳机未返回设备列表")?;
  let complete=self.items.len()==reported_count as usize;
  Ok(PeerListing{peers:self.items.into_values().collect(),complete,reported_count,notice:if complete{None}else{Some("已更新返回的设备，部分记录未返回".into())}})
 }
 fn push(&mut self,f:Fields)->Result<bool,String>{
 let count=byte(&f,2).ok_or("设备列表缺少条数")?;if count>32{return Err("设备列表过大".into())}
 if self.count.is_some_and(|previous|previous!=count){return Err("枚举期间设备条数发生变化，请只读刷新".into())}self.count=Some(count);if count==0{return Ok(true)}
  let index=byte(&f,3).ok_or("设备列表缺少索引")?;let mac=f.get(&4).filter(|v|v.len()==6).ok_or("设备地址长度无效")?;
  if index>=count{return Err("设备列表索引越界".into())}
  let state=byte(&f,5).ok_or("设备连接状态缺失")?;
  let peer=Peer{address:mac.iter().map(|v|format!("{v:02x}")).collect(),name:f.get(&9).map(|v|String::from_utf8_lossy(v).trim_end_matches('\0').to_string()).unwrap_or_default(),state,preferred:byte(&f,7),auto_connect:byte(&f,8)};
  if self.items.get(&index).is_some_and(|p|p!=&peer)||self.items.iter().any(|(i,p)|*i!=index&&p.address==peer.address){return Err("设备列表存在冲突记录，请只读刷新".into())}
  self.items.insert(index,peer);Ok(self.items.len()==count as usize)
}}
pub fn manage_peer(id:&str,address:&str,action:&str)->Result<Vec<Peer>,String>{
 let before=peers(id)?;let peer=before.iter().find(|p|p.address==address).ok_or("设备不在最新列表")?;
 let Some(frame)=plan_peer(peer,action)? else{return Ok(before)};
 let s=session(id)?;
 confirm_once(||{let result=s.send(&frame);drop(s);result},||{std::thread::sleep(std::time::Duration::from_millis(500));peers(id)},|after|peer_list_matches(after,address,action))
 .map_err(|e|format!("{e}；连接可能已切换"))
}
pub(crate) fn peer_list_matches(peers:&[Peer],address:&str,action:&str)->bool{let peer=peers.iter().find(|p|p.address==address);if action=="clear_preferred"{peer.is_some_and(|p|p.preferred==Some(0))&&peers.iter().all(|p|p.preferred==Some(0))}else if action=="unpair"{peer.is_none()}else{peer.is_some_and(|p|peer_matches(p,action))}}
pub(crate) fn peer_matches(p:&Peer,action:&str)->bool{match action{"connect"=>[1,9].contains(&p.state),"disconnect"=>p.state==0,"auto_on"=>p.auto_connect==Some(1),"auto_off"=>p.auto_connect==Some(0),"preferred"=>p.preferred==Some(1),"clear_preferred"=>p.preferred==Some(0),_=>false}}
pub(crate) fn plan_peer(peer:&Peer,action:&str)->Result<Option<Vec<u8>>,String>{
 let (cmd,tag)=match action{"connect"=>([0x2b,0x33],1),"disconnect"=>([0x2b,0x33],2),"unpair"=>([0x2b,0x33],3),"auto_on"=>([0x2b,0x33],4),"auto_off"=>([0x2b,0x33],5),"preferred"|"clear_preferred"=>([0x2b,0x32],1),_=>return Err("不允许此操作".into())};
 if ![0,1,9].contains(&peer.state)||(matches!(action,"preferred"|"clear_preferred")&&!peer.preferred.is_some_and(|v|v<=1))||(action.starts_with("auto_")&&!peer.auto_connect.is_some_and(|v|v<=1)){return Err("设备未报告已知状态或所需能力；本次未发送写入".into())}
 if peer.address.len()!=12||!peer.address.bytes().all(|c|c.is_ascii_hexdigit()){return Err("设备地址无效".into())}
 if peer_matches(peer,action){return Ok(None)}
 // Clearing the global preference uses the zero address, not the selected peer MAC.
 let mac=if action=="clear_preferred"{vec![0;6]}else{(0..12).step_by(2).map(|i|u8::from_str_radix(&peer.address[i..i+2],16).unwrap()).collect()};
 Ok(Some(protocol::frame(cmd,&[(tag,mac)])))
}
#[cfg(test)]mod tests{use super::*;
 #[test]fn unified_swipe_requires_two_matching_known_sides_and_writes_both(){
  let s=specs().into_iter().find(|s|s.key=="swipe").unwrap();
  for original in [0,255]{
   let before=decode(&s,[(1,vec![original]),(2,vec![original])].into());
   assert_eq!(before.options,vec![0,255]);assert!(plan_setting(&s,&before,original).unwrap().is_none());
   let target=if original==0{255}else{0};
   let frame=plan_setting(&s,&before,target).unwrap().unwrap();
   assert_eq!(protocol::parse(&frame).unwrap(),([0x2b,0x1e],[(1,vec![target]),(2,vec![target])].into()));
   assert!(plan_setting(&s,&before,1).is_err());
  }
  for raw in [Fields::new(),[(1,vec![0])].into(),[(1,vec![0]),(2,vec![255])].into(),[(1,vec![7]),(2,vec![7])].into(),[(1,vec![0,0]),(2,vec![0])].into()] {
   let before=decode(&s,raw);assert!(before.options.is_empty());assert!(plan_setting(&s,&before,255).is_err());
  }
  assert!(!specs().iter().any(|s|s.key=="swipe_left"||s.key=="swipe_right"));
 }
 #[test]fn unified_swipe_partial_readback_never_succeeds_or_retries(){
  use std::cell::Cell;let s=specs().into_iter().find(|s|s.key=="swipe").unwrap();
  for right in [Some(0),None,Some(7)]{
   let writes=Cell::new(0);let mut raw:Fields=[(1,vec![255])].into();if let Some(v)=right{raw.insert(2,vec![v]);}
   let result=confirm_once(||{writes.set(writes.get()+1);Ok(())},||Ok(decode(&s,raw)),|after|after.value==Some(255));
   assert!(result.is_err());assert_eq!(writes.get(),1);
  }
  let result=confirm_once(||Ok(()),||Ok(decode(&s,[(1,vec![255]),(2,vec![255])].into())),|after|after.value==Some(255));assert_eq!(result.unwrap().value,Some(255));
 }
 #[test]fn studio_sparse_slots_keep_observed_devices_without_claiming_completeness(){
  let mut rows=PeerRows::default();assert!(PeerRows::default().finish().is_err());
  for index in [4,6,5,3,2,0]{let f:Fields=[(2,vec![7]),(3,vec![index]),(4,vec![0,1,2,3,4,index]),(5,vec![if index==4||index==6{1}else{0}])].into();assert!(!rows.push(f).unwrap())}
  let result=rows.finish().unwrap();assert_eq!(result.peers.len(),6);assert_eq!(result.reported_count,7);assert!(!result.complete);assert!(result.notice.is_some());assert_eq!(result.peers.iter().filter(|p|p.state==1).count(),2);
  let mut empty=PeerRows::default();assert!(empty.push([(2,vec![0])].into()).unwrap());let result=empty.finish().unwrap();assert!(result.complete);assert!(result.peers.is_empty());
 }
 #[test]fn unknown_boolean_preserved(){let s=specs().remove(0);let r=decode(&s,[(1,vec![7])].into());assert_eq!(r.value,Some(7));assert!(r.options.is_empty())}
 #[test]fn malformed_cannot_write(){let s=specs().remove(0);assert!(decode(&s,[(1,vec![1,0])].into()).value.is_none())}
 #[test]fn model_uncertain_gestures_are_readonly(){for key in ["long_left","long_right"]{let s=specs().into_iter().find(|s|s.key==key).unwrap();let r=decode(&s,[(s.tag,vec![10]),(3,vec![0,1,10,18,255])].into());assert_eq!(r.value,Some(10));assert!(r.options.is_empty());assert!(plan_setting(&s,&r,1).is_err());}}
 #[test]fn advertised_known_actions_and_exact_wire(){for(key,cmd,tag)in [("double_left",[1,0x1f],1),("double_right",[1,0x1f],2),("triple_left",[1,0x25],1),("triple_right",[1,0x25],2)]{let s=specs().into_iter().find(|s|s.key==key).unwrap();let r=decode(&s,[(tag,vec![1]),(3,vec![0,1,2,5,7,18,255,2])].into());assert_eq!(r.options,vec![0,1,2,7,255]);assert_eq!(protocol::parse(&plan_setting(&s,&r,2).unwrap().unwrap()).unwrap(),(cmd,[(tag,vec![2])].into()));assert!(plan_setting(&s,&r,5).is_err());assert!(plan_setting(&s,&r,1).unwrap().is_none());}}
 #[test]fn unknown_original_cannot_be_overwritten(){let s=specs().into_iter().find(|s|s.key=="triple_left").unwrap();let r=decode(&s,[(1,vec![5]),(3,vec![1,2,5])].into());assert_eq!(r.value,Some(5));assert!(plan_setting(&s,&r,2).is_err());}
 #[test]fn identity_failure_stops_all_following_queries(){let mut calls=0;let(settings,stopped)=probe_settings(|_|{calls+=1;Err(ProbeError::Channel("0107 timeout".into()))});assert_eq!(calls,1);assert!(stopped.is_some());assert_eq!(settings.len(),11);assert!(settings.iter().all(|s|s.value.is_none()&&s.options.is_empty()));}
 #[test]fn isolated_feature_error_does_not_poison_next_session(){let mut calls=0;let(settings,stopped)=probe_settings(|s|{calls+=1;if calls==1{Err(ProbeError::Query("feature timeout".into()))}else{Ok([(s.tag,vec![1]),(3,vec![1,2])].into())}});assert_eq!(calls,8);assert!(stopped.is_none());assert!(settings[0].error.is_some());assert_eq!(settings[1].value,Some(1));}
 #[test]fn write_once_and_readback_are_required(){use std::cell::Cell;let writes=Cell::new(0);let result=confirm_once(||{writes.set(writes.get()+1);Ok(())},||Ok(2),|v|*v==2);assert_eq!(result.unwrap(),2);assert_eq!(writes.get(),1);assert!(confirm_once(||Ok(()),||Ok(1),|v|*v==2).unwrap_err().contains("不一致"));assert!(confirm_once::<u8>(||Ok(()),||Err("timeout".into()),|_|true).unwrap_err().contains("可能已生效"));}
 #[test]fn partial_write_failure_never_retries_or_reads(){let e=confirm_once::<u8>(||Err("partial send".into()),||panic!("must not read after partial send"),|_|true).unwrap_err();assert!(e.contains("结果未知"));}
 fn peer()->Peer{Peer{address:"001122334455".into(),name:"fixture".into(),state:0,preferred:Some(0),auto_connect:Some(0)}}
 #[test]fn clear_priority_uses_zero_address_and_requires_known_capability(){let mut p=peer();p.preferred=Some(1);let frame=plan_peer(&p,"clear_preferred").unwrap().unwrap();assert_eq!(protocol::parse(&frame).unwrap(),([0x2b,0x32],[(1,vec![0;6])].into()));p.preferred=Some(0);assert!(plan_peer(&p,"clear_preferred").unwrap().is_none());for v in [None,Some(7)]{p.preferred=v;assert!(plan_peer(&p,"clear_preferred").is_err())}p.preferred=Some(1);p.state=8;assert!(plan_peer(&p,"clear_preferred").is_err());p.state=0;p.address="bad".into();assert!(plan_peer(&p,"clear_preferred").is_err());}
 #[test]fn clear_priority_requires_all_reported_peers_to_confirm_no_preference(){let p=peer();let mut other=p.clone();other.address="001122334466".into();assert!(peer_list_matches(&[p.clone(),other.clone()],&p.address,"clear_preferred"));for v in [Some(1),None,Some(7)]{other.preferred=v;assert!(!peer_list_matches(&[p.clone(),other.clone()],&p.address,"clear_preferred"))}assert!(!peer_list_matches(&[],&p.address,"clear_preferred"));assert!(!peer_list_matches(&[other],&p.address,"clear_preferred"));}
 #[test]fn peer_wire_and_forbidden_actions(){for(action,cmd,tag)in [("unpair",[0x2b,0x33],3),("connect",[0x2b,0x33],1),("auto_on",[0x2b,0x33],4),("preferred",[0x2b,0x32],1)]{let p=peer();let frame=plan_peer(&p,action).unwrap().unwrap();assert_eq!(protocol::parse(&frame).unwrap(),(cmd,[(tag,vec![0,17,34,51,68,85])].into()));}let p=peer();assert!(!peer_list_matches(&[p.clone()],&p.address,"unpair"));assert!(peer_list_matches(&[],&p.address,"unpair"));assert!(!peer_list_matches(&[],&p.address,"connect"));assert!(plan_peer(&p,"unknown").is_err());assert!(plan_peer(&p,"disconnect").unwrap().is_none());assert!(!peer_matches(&p,"connect"));}
 #[test]fn absent_or_unknown_peer_fields_reject_writes(){let mut p=peer();p.preferred=None;p.auto_connect=Some(7);assert!(plan_peer(&p,"preferred").is_err());assert!(plan_peer(&p,"auto_off").is_err());p.state=8;assert!(plan_peer(&p,"connect").is_err());p.state=0;p.address="bad".into();assert!(plan_peer(&p,"connect").is_err());}
 #[test]fn peer_list_rejects_conflicting_and_partial_snapshots(){let mut rows=PeerRows::default();let f:Fields=[(2,vec![2]),(3,vec![0]),(4,vec![0,1,2,3,4,5]),(5,vec![0])].into();assert!(!rows.push(f.clone()).unwrap());assert!(!rows.push(f.clone()).unwrap());assert_eq!(rows.items.len(),1);let mut changed=f.clone();changed.insert(2,vec![1]);assert!(rows.push(changed).is_err());let mut rows=PeerRows::default();rows.push(f.clone()).unwrap();let mut duplicate=f.clone();duplicate.insert(3,vec![1]);assert!(rows.push(duplicate).is_err());let mut complete=f;complete.insert(3,vec![1]);complete.insert(4,vec![0,1,2,3,4,6]);assert!(rows.push(complete).unwrap());}
}
