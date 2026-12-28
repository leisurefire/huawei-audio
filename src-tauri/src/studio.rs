//! Studio-specific protocol adapter. Upstream protocol facts, not copied implementation.
use crate::{bluetooth::{self,Reading,Session},protocol::{self,Fields}};
use serde::Serialize;
use std::time::{Duration,Instant};
#[path="studio_extra.rs"] pub mod extra;
#[derive(Clone,Debug,Serialize,PartialEq)]pub struct Anc{pub mode:u8,pub level:u8}
#[derive(Clone,Serialize)]pub struct Snapshot{pub reading:Reading,pub anc:Option<Anc>,pub anc_sampled:u64,pub anc_cycle:extra::Extra,pub auto_pause:Option<u8>,pub dual_enabled:Option<u8>,pub peers:Vec<crate::freeclip::Peer>,pub peers_error:Option<String>,pub peers_complete:bool,pub peers_notice:Option<String>,pub gestures:Vec<crate::freeclip::Setting>,pub errors:Vec<String>}
fn byte(f:&Fields,t:u8)->Option<u8>{f.get(&t).filter(|v|v.len()==1).map(|v|v[0])}
fn text(f:&Fields,t:u8)->String{f.get(&t).map(|v|String::from_utf8_lossy(v).trim_end_matches('\0').to_string()).unwrap_or_default()}
fn session(id:&str)->Result<(Session,String,String,Option<crate::appearance::Identity>),String>{
 if !bluetooth::devices()?.iter().any(|d|d.id==id&&d.kind=="studio"&&d.connected){return Err("需要 Windows 已连接的 FreeBuds Studio".into())}
 let s=Session::open(id)?;let f=s.read([1,7],&[2,3,7,10,15,25])?;let model=text(&f,15);let firmware=text(&f,7);
 if model!="BTFM0001"||firmware.is_empty(){return Err("型号未通过 BTFM0001 Studio 校验或固件缺失，停止探测".into())}s.authorize_events(&model);Ok((s,model,firmware,crate::appearance::decode(&f)))
}
pub fn decode_anc(f:&Fields)->Option<Anc>{f.get(&1).filter(|v|v.len()==2).map(|v|Anc{level:v[0],mode:v[1]})}
fn battery(f:&Fields)->[Option<u8>;4]{[byte(f,1).filter(|v|*v<=100),None,None,None]}
// Keep a successful, identity-checked battery session for the remaining reads.
// On a cache hit no socket is opened here. The next query then opens its own.
fn read_battery(id:&str, link:&mut Option<Session>)->Result<Reading,String>{
 crate::device_io::battery(id,||{
  let(s,model,firmware,appearance)=session(id)?;
  let raw=s.read([1,8],&[1,2,3])?;
  *link=Some(s);
  Ok(Reading{model,firmware,appearance,battery:battery(&raw),charging:crate::events::charging(&raw),eq:None,presets:vec![],sampled:crate::events::now()})
 })
}
pub fn read(id:&str)->Result<Reading,String>{read_battery(id,&mut None)}
pub fn probe(id:&str)->Result<Snapshot,String>{
 let mut link=None;
 let mut reading=read_battery(id,&mut link)?;let mut errors=vec![];
 let mut query=|cmd,tags:&[u8],label:&str|->Result<Option<Fields>,String>{
  if link.is_none(){link=Some(session(id)?.0)}
  match link.as_ref().unwrap().read(cmd,tags){
   Ok(fields)=>Ok(Some(fields)),
   Err(error)=>{link=None;errors.push(format!("{label}读取失败：{error}"));Ok(None)}
  }
 };
 let anc_fields=query([0x2b,0x2a],&[1,2],"声音模式")?;
 let anc=anc_fields.as_ref().and_then(decode_anc);
 let anc_sampled=crate::events::now();
 let pause_fields=query([0x2b,0x11],&[1],"自动暂停")?;
 let auto_pause=pause_fields.as_ref().and_then(|f|byte(f,1)).filter(|v|*v<=1);
 let eq=query([0x2b,0x4a],&[1,2,3],"EQ")?;
 reading.eq=eq.as_ref().and_then(|f|byte(f,2));
 // Studio exposes current EQ but does not enumerate presets. These three IDs
 // come from its model-specific upstream profile, never from FreeClip options.
 reading.presets=if reading.eq.is_some_and(|v|[1,2,3].contains(&v)){vec![1,2,3]}else{vec![]};
 let dual_enabled=query([0x2b,0x2f],&[1],"双设备开关")?.as_ref().and_then(|f|byte(f,1));
 // These gestures have no verified writable UI. Keep optional exploration in
 // the explicit diagnostic command instead of every automatic refresh.
 let gestures=vec![];
 // ANC cycle was confirmed by the user on Studio. Include it in ordinary
 // read-only refresh, while leaving unverified gestures strictly on demand.
 if anc_fields.is_some()&&anc.is_none(){errors.push("声音模式响应格式未知".into())}
 if pause_fields.is_some()&&auto_pause.is_none(){errors.push("自动暂停值未知，不开放写入".into())}
 let cycle_read=(||{
  if link.is_none(){link=Some(session(id)?.0)}
  extra::read_with(link.as_ref().unwrap(),"anc_cycle")
 })();
 if cycle_read.is_err(){link=None}
 let anc_cycle=extra::cycle_snapshot(cycle_read);
 let listing=link.map(Ok).unwrap_or_else(||session(id).map(|s|s.0)).and_then(crate::freeclip::peer_listing_from_session);
 let(peers,peers_error,peers_complete,peers_notice)=match listing{Ok(p)=>(p.peers,None,p.complete,p.notice),Err(e)=>(vec![],Some(e),false,None)};
 Ok(Snapshot{reading,anc,anc_sampled,anc_cycle,auto_pause,dual_enabled,peers,peers_error,peers_complete,peers_notice,gestures,errors})
}
pub fn peer_listing(id:&str)->Result<crate::freeclip::PeerListing,String>{let(s,_,_,_)=session(id)?;crate::freeclip::peer_listing_from_session(s)}
#[derive(Clone,Serialize)]pub struct Connections{pub dual_enabled:Option<u8>,pub dual_error:Option<String>,pub peers:Vec<crate::freeclip::Peer>,pub peers_error:Option<String>,pub peers_complete:bool,pub peers_notice:Option<String>}
pub fn connections(id:&str)->Result<Connections,String>{
 let(s,_,_,_)=session(id)?;
 let(dual_enabled,dual_error)=match s.read([0x2b,0x2f],&[1]){Ok(f)=>match byte(&f,1).filter(|v|*v<=1){Some(v)=>(Some(v),None),None=>(None,Some("双设备开关状态未知".into()))},Err(e)=>(None,Some(e))};
 let listing=if dual_error.is_none(){crate::freeclip::peer_listing_from_session(s)}else{drop(s);peer_listing(id)};
 let(peers,peers_error,peers_complete,peers_notice)=match listing{Ok(p)=>(p.peers,None,p.complete,p.notice),Err(e)=>(vec![],Some(e),false,None)};
 Ok(Connections{dual_enabled,dual_error,peers,peers_error,peers_complete,peers_notice})
}
fn plan_extra(key:&str,value:u8,current:Option<u8>,expected:u8)->Result<Option<Vec<u8>>,String>{
 let(cmd,valid)=match key{"eq"=>([0x2b,0x49],&[1,2,3][..]),"dual_enabled"=>([0x2b,0x2e],&[0,1][..]),_=>return Err("未知 Studio 扩展设置".into())};
 let current=current.filter(|v|valid.contains(v)).ok_or("未读到有效原值，本次未写入")?;
 if !valid.contains(&value){return Err("未知目标选项，本次未写入".into())}if current!=expected{return Err("设备状态已变化，请刷新后操作".into())}if value==current{return Ok(None)}
 Ok(Some(protocol::frame(cmd,&[(1,vec![value])])))
}
pub fn manage_peer(id:&str,address:&str,action:&str)->Result<crate::freeclip::PeerListing,String>{
 let before=peer_listing(id)?;let peer=before.peers.iter().find(|p|p.address==address).ok_or("设备不在最新列表")?;
 let Some(frame)=crate::freeclip::plan_peer(peer,action)? else{return Ok(before)};
 let(s,_,_,_)=session(id)?;s.send(&frame).map_err(|e|format!("写入结果未知，请刷新；不自动重发；{e}"))?;drop(s);
 std::thread::sleep(Duration::from_millis(500));
 let after=peer_listing(id).map_err(|e|format!("连接可能已切换，回读失败；请刷新，不自动重发；{e}"))?;
 confirm_peer_listing(after,address,action)
}
fn confirm_peer_listing(mut after:crate::freeclip::PeerListing,address:&str,action:&str)->Result<crate::freeclip::PeerListing,String>{
 if action=="clear_preferred"&&!after.complete{return Err("取消优先已发送，但列表回读不完整，自动优先状态待确认；请刷新，不自动重发".into())}
 if !crate::freeclip::peer_list_matches(&after.peers,address,action){return Err("设备列表回读未确认目标状态，请刷新；不自动重发或回滚".into())}if action=="unpair"&&!after.complete{after.notice=Some("列表已刷新，取消配对结果待确认".into())}Ok(after)
}
fn levels(mode:u8)->&'static [u8]{match mode{1=>&[0,1,2,3],2=>&[1,2],_=>&[]}}
fn plan(anc:Option<&Anc>,auto:Option<u8>,key:&str,value:u8,expected:u8,expected_mode:u8)->Result<Option<Vec<u8>>,String>{
 let(cmd,data,current)=if key=="auto_pause"{let current=auto.filter(|v|*v<=1).ok_or("自动暂停未读到有效原值")?;if value>1{return Err("未知自动暂停选项".into())}([0x2b,0x10],vec![value],current)}else{
 let a=anc.ok_or("声音模式未知")?;if a.mode>2||(a.mode!=0&&!levels(a.mode).contains(&a.level)){return Err("原声音模式或级别未知，禁止覆盖".into())}if a.mode!=expected_mode{return Err("声音模式已变化，请重新读取".into())}
 match key{"mode"=>{if value>2{return Err("未知声音模式".into())}([0x2b,4],vec![value,if value==0{0}else{255}],a.mode)},"level"=>{if !levels(a.mode).contains(&value){return Err("当前模式不支持该级别".into())}([0x2b,4],vec![a.mode,value],a.level)},_=>return Err("Studio 不提供此控制，EQ/双设备/手势不可借用 FreeClip 命令".into())}};
 if current!=expected{return Err("设备状态已变化，请重新读取后确认".into())}if current==value{return Ok(None)}Ok(Some(protocol::frame(cmd,&[(1,data)])))
}
#[derive(Debug,Serialize)]pub struct SettingUpdate{pub key:String,pub value:u8,pub anc:Option<Anc>,pub sampled:u64}
// Keep a fresh identity-validated connection for readback, but query only the
// changed setting. A slow/unsupported unrelated feature must not delay a write.
trait SettingSession{
 fn read_setting(&self,cmd:[u8;2],tags:&[u8])->Result<Fields,String>;
 fn send_setting(&self,frame:&[u8])->Result<(),String>;
}
impl SettingSession for Session{
 fn read_setting(&self,cmd:[u8;2],tags:&[u8])->Result<Fields,String>{self.read(cmd,tags)}
 fn send_setting(&self,frame:&[u8])->Result<(),String>{self.send(frame)}
}
fn setting_query(key:&str)->Result<([u8;2],&'static [u8]),String>{match key{
 "mode"|"level"=>Ok(([0x2b,0x2a],&[1,2])),"auto_pause"=>Ok(([0x2b,0x11],&[1])),
 "eq"=>Ok(([0x2b,0x4a],&[1,2,3])),"dual_enabled"=>Ok(([0x2b,0x2f],&[1])),_=>Err("未知 Studio 设置".into())}}
fn setting_update(key:&str,f:&Fields)->Result<SettingUpdate,String>{
 let anc=if key=="mode"||key=="level"{Some(decode_anc(f).filter(|a|a.mode<=2&&(a.mode==0||levels(a.mode).contains(&a.level))).ok_or("声音模式响应无效")?)}else{None};
 let value=match key{"mode"=>anc.as_ref().map(|a|a.mode),"level"=>anc.as_ref().map(|a|a.level),"eq"=>byte(f,2).filter(|v|[1,2,3].contains(v)),"auto_pause"|"dual_enabled"=>byte(f,1).filter(|v|*v<=1),_=>None}.ok_or("设置响应无效")?;
 Ok(SettingUpdate{key:key.into(),value,anc,sampled:crate::events::now()})
}
fn read_setting_with<S:SettingSession>(s:&S,key:&str)->Result<SettingUpdate,String>{
 let(cmd,tags)=setting_query(key)?;
 setting_update(key,&s.read_setting(cmd,tags)?)
}
// Recover a stale/uncertain setting without reissuing a write or a full probe.
pub fn read_setting(id:&str,key:&str)->Result<SettingUpdate,String>{
 setting_query(key)?;
 let(s,_,_,_)=session(id)?;
 read_setting_with(&s,key)
}
fn set_with<S:SettingSession>(mut open:impl FnMut()->Result<S,String>,key:&str,value:u8,expected:u8,expected_mode:u8)->Result<SettingUpdate,String>{
 let(cmd,tags)=setting_query(key)?;
 let s=open()?;
 let before=setting_update(key,&s.read_setting(cmd,tags)?)?;
 let frame=if key=="eq"||key=="dual_enabled"{plan_extra(key,value,Some(before.value),expected)?}else{plan(before.anc.as_ref(),Some(before.value),key,value,expected,expected_mode)?};
 let Some(frame)=frame else{return Ok(before)};
 s.send_setting(&frame).map_err(|e|format!("写入结果未知，可能已生效；请只读刷新，不重试；{e}"))?;
 let fields=bluetooth::readback(s,true,&mut open,|s|s.read_setting(cmd,tags)).map_err(|e|format!("回读失败，结果未知；请只读刷新，不重试；{e}"))?;
 let after=setting_update(key,&fields)?;
 if after.value!=value||(key=="level"&&!after.anc.as_ref().is_some_and(|a|a.mode==expected_mode)){return Err("设备回读不匹配，未确认成功；不自动回滚或重发".into())}
 Ok(after)
}
pub fn set(id:&str,key:&str,value:u8,expected:u8,expected_mode:u8)->Result<SettingUpdate,String>{set_with(||session(id).map(|(s,_,_,_)|s),key,value,expected,expected_mode)}
pub fn observe(id:&str)->Result<Vec<crate::freeclip::Observed>,String>{let(s,_,_,_)=session(id)?;let end=Instant::now()+Duration::from_secs(8);let mut out=vec![];while out.len()<64{match s.next_event(end)?{None=>break,Some((cmd,fields))=>{if [[1,0x27],[0x2b,0x2a],[0x2b,3],[0x2b,0x36]].contains(&cmd){out.push(crate::freeclip::Observed{command:format!("{:02X}{:02X}",cmd[0],cmd[1]),fields,in_ear:None})}}}}Ok(out)}

// Explicit opt-in diagnostics only. Fixed known read commands, never a raw-command
// interface, never invoked by background refresh. Each query gets a fresh session.
const EXTRA_READS:&[(&str,[u8;2],&[u8])]=&[
 ("dual_enabled",[0x2b,0x2f],&[1]),
 ("eq",[0x2b,0x4a],&[1,2,3,4,5,6,7,8]),
 ("double_tap",[1,0x20],&[1,2,3,4]),
 ("triple_tap",[1,0x26],&[1,2,3,4]),
 ("long_tap",[0x2b,0x17],&[1,2,3,4]),
 ("swipe",[0x2b,0x1f],&[1,2,3,4]),
];
pub fn explore(id:&str)->Result<serde_json::Value,String>{
 let before=probe(id)?;
 let mut results=vec![];
 for &(key,cmd,tags) in EXTRA_READS {
  let(s,_,_,_)=session(id)?; // Identity/connection failure stops the whole batch.
  let result=s.read(cmd,tags);
  results.push(serde_json::json!({"key":key,"command":format!("{:02X}{:02X}",cmd[0],cmd[1]),"result":result}));
 }
 let(s,_,_,_)=session(id)?;
 let peers=crate::freeclip::peers_from_session(s);
 let after=probe(id)?;
 Ok(serde_json::json!({"before":before,"queries":results,"peers":peers,"after":after,"writes_sent":0}))
}
#[cfg(test)]mod tests{use super::*;
 #[test]fn automatic_priority_requires_a_complete_readback(){let listing=|complete|crate::freeclip::PeerListing{peers:vec![crate::freeclip::Peer{address:"001122334455".into(),name:"fixture".into(),state:1,preferred:Some(0),auto_connect:Some(1)}],complete,reported_count:if complete{1}else{2},notice:None};assert!(confirm_peer_listing(listing(true),"001122334455","clear_preferred").is_ok());assert!(confirm_peer_listing(listing(false),"001122334455","clear_preferred").err().unwrap().contains("自动优先状态待确认"));}
 use std::{cell::RefCell,collections::VecDeque,rc::Rc};
 #[derive(Default)]struct Script{responses:VecDeque<Result<Fields,String>>,reads:Vec<([u8;2],Vec<u8>)>,writes:Vec<([u8;2],Fields)>,opens:usize,active:bool,fail_send:bool}
 struct MockSession(Rc<RefCell<Script>>);
 impl Drop for MockSession{fn drop(&mut self){self.0.borrow_mut().active=false}}
 impl SettingSession for MockSession{
  fn read_setting(&self,cmd:[u8;2],tags:&[u8])->Result<Fields,String>{let mut s=self.0.borrow_mut();s.reads.push((cmd,tags.to_vec()));s.responses.pop_front().expect("unexpected extra query")}
  fn send_setting(&self,frame:&[u8])->Result<(),String>{let mut s=self.0.borrow_mut();s.writes.push(protocol::parse(frame).unwrap());if s.fail_send{Err("send failed".into())}else{Ok(())}}
 }
 fn scripted(key:&str,value:u8,expected:u8,mode:u8,responses:Vec<Result<Fields,String>>,fail_send:bool)->(Result<SettingUpdate,String>,Rc<RefCell<Script>>){
  let script=Rc::new(RefCell::new(Script{responses:responses.into(),fail_send,..Default::default()}));
  let result=set_with(||{let mut s=script.borrow_mut();assert!(!s.active,"old session must close before readback");s.active=true;s.opens+=1;Ok(MockSession(script.clone()))},key,value,expected,mode);
  (result,script)
 }
 #[test]fn recovery_reads_only_the_requested_field_and_never_writes(){
  let script=Rc::new(RefCell::new(Script{responses:vec![Ok([(1,vec![3,1])].into())].into(),..Default::default()}));
  let session=MockSession(script.clone());
  let update=read_setting_with(&session,"mode").unwrap();
  assert_eq!(update.value,1);assert_eq!(update.anc,Some(Anc{mode:1,level:3}));
  assert_eq!(script.borrow().reads,vec![([0x2b,0x2a],vec![1,2])]);assert!(script.borrow().writes.is_empty());
  assert!(read_setting_with(&session,"unsupported").is_err());assert_eq!(script.borrow().reads.len(),1);
 }
 #[test]fn setting_changes_only_query_the_affected_field(){
  for(key,value,expected,mode,cmd,tags,write,before,after,data)in [
   ("mode",2,1,1,[0x2b,0x2a],vec![1,2],[0x2b,4],[(1,vec![0,1])].into(),[(1,vec![2,2])].into(),vec![2,255]),
   ("level",3,0,1,[0x2b,0x2a],vec![1,2],[0x2b,4],[(1,vec![0,1])].into(),[(1,vec![3,1])].into(),vec![1,3]),
   ("auto_pause",0,1,255,[0x2b,0x11],vec![1],[0x2b,0x10],[(1,vec![1])].into(),[(1,vec![0])].into(),vec![0]),
   ("eq",2,1,255,[0x2b,0x4a],vec![1,2,3],[0x2b,0x49],[(2,vec![1])].into(),[(2,vec![2])].into(),vec![2]),
   ("dual_enabled",0,1,255,[0x2b,0x2f],vec![1],[0x2b,0x2e],[(1,vec![1])].into(),[(1,vec![0])].into(),vec![0])]{
   let(result,script)=scripted(key,value,expected,mode,vec![Ok(before),Ok(after)],false);
   let result=result.unwrap();assert_eq!(result.key,key);assert_eq!(result.value,value);
   let s=script.borrow();assert_eq!(s.opens,1);assert_eq!(s.reads,vec![(cmd,tags.clone()),(cmd,tags)]);assert_eq!(s.writes,vec![(write,[(1,data)].into())]);assert!(!s.active);
  }
 }
 #[test]fn no_op_and_stale_state_do_not_write_or_open_readback(){
  for(value,expected,ok)in [(1,1,true),(2,3,false)]{
   let(result,script)=scripted("eq",value,expected,255,vec![Ok([(2,vec![1])].into())],false);
   assert_eq!(result.is_ok(),ok);let s=script.borrow();assert_eq!(s.opens,1);assert_eq!(s.reads.len(),1);assert!(s.writes.is_empty());
  }
 }
 #[test]fn failed_send_does_not_retry_or_read_back(){
  let(result,script)=scripted("auto_pause",0,1,255,vec![Ok([(1,vec![1])].into())],true);
  assert!(result.unwrap_err().contains("写入结果未知"));let s=script.borrow();assert_eq!(s.opens,1);assert_eq!(s.reads.len(),1);assert_eq!(s.writes.len(),1);
 }
 #[test]fn bad_readback_never_reports_success_or_retries(){
  for after in [Ok([(2,vec![1])].into()),Ok([(2,vec![9])].into()),Ok(Fields::new()),Err("timeout".into())]{
   let mut responses=vec![Ok([(2,vec![1])].into()),after];let expected_opens=if responses[1].is_err(){responses.push(Err("timeout".into()));2}else{1};
   let(result,script)=scripted("eq",2,1,255,responses,false);
   assert!(result.is_err());let s=script.borrow();assert_eq!(s.opens,expected_opens);assert_eq!(s.writes.len(),1);assert_eq!(s.reads.len(),expected_opens+1);
  }
  let(result,_)=scripted("level",1,0,1,vec![Ok([(1,vec![0,1])].into()),Ok([(1,vec![1,2])].into())],false);
  assert!(result.unwrap_err().contains("回读不匹配"));
  let(result,_)=scripted("mode",2,1,1,vec![Ok([(1,vec![0,1])].into()),Ok([(1,vec![9,2])].into())],false);
  assert!(result.is_err());
 }
 #[test]fn unknown_setting_is_rejected_before_connecting(){let(result,script)=scripted("unknown",1,0,0,vec![],false);assert!(result.is_err());assert_eq!(script.borrow().opens,0);}
 #[test]fn extra_writes_require_known_fresh_values(){for(key,cmd,before,value)in [("eq",[0x2b,0x49],1,2),("dual_enabled",[0x2b,0x2e],1,0)]{assert_eq!(protocol::parse(&plan_extra(key,value,Some(before),before).unwrap().unwrap()).unwrap(),(cmd,[(1,vec![value])].into()));assert!(plan_extra(key,value,None,before).is_err());assert!(plan_extra(key,value,Some(9),9).is_err());assert!(plan_extra(key,value,Some(before),7).is_err());assert!(plan_extra(key,before,Some(before),before).unwrap().is_none());}assert!(plan_extra("eq",9,Some(1),1).is_err());assert!(plan_extra("unpair",0,Some(1),1).is_err());}
 #[test]fn exploration_only_uses_known_read_commands(){assert_eq!(EXTRA_READS.iter().map(|(_,cmd,_)|*cmd).collect::<Vec<_>>(),vec![[0x2b,0x2f],[0x2b,0x4a],[1,0x20],[1,0x26],[0x2b,0x17],[0x2b,0x1f]]);}
 #[test]fn studio_battery_is_not_tws(){assert_eq!(battery(&[(1,vec![42]),(2,vec![1,2,3])].into()),[Some(42),None,None,None]);assert_eq!(battery(&[(1,vec![255])].into()),[None;4]);}
 #[test]fn anc_wire_order_and_mode_levels(){let a=Anc{mode:1,level:0};let frame=plan(Some(&a),None,"mode",2,1,1).unwrap().unwrap();assert_eq!(protocol::parse(&frame).unwrap(),([0x2b,4],[(1,vec![2,255])].into()));let frame=plan(Some(&a),None,"level",3,0,1).unwrap().unwrap();assert_eq!(protocol::parse(&frame).unwrap().1[&1],vec![1,3]);assert!(plan(Some(&Anc{mode:2,level:2}),None,"level",3,2,2).is_err());}
 #[test]fn response_order_unknown_and_stale(){assert_eq!(decode_anc(&[(1,vec![3,1])].into()),Some(Anc{mode:1,level:3}));assert!(decode_anc(&[(1,vec![1])].into()).is_none());assert!(plan(Some(&Anc{mode:9,level:0}),None,"mode",0,9,9).is_err());assert!(plan(Some(&Anc{mode:1,level:0}),None,"mode",2,0,1).is_err());}
 #[test]fn no_op_and_unsupported_writes(){assert!(plan(None,Some(1),"auto_pause",1,1,255).unwrap().is_none());assert!(plan(None,Some(7),"auto_pause",0,7,255).is_err());assert!(plan(Some(&Anc{mode:1,level:0}),None,"eq",1,1,1).is_err());}
}
