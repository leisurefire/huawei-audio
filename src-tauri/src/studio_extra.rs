//! Studio ANC cycle and explicit gesture experiments. Wire facts from
//! OpenFreebuds 0b4f14c; shared handlers are NOT proof of Studio compatibility.
use super::{session, SettingSession};
use crate::{protocol::{self, Fields}, freeclip::Setting};
use serde::Serialize;

#[derive(Clone, Serialize)]
pub struct Extra { pub key:String, pub fields:Fields, pub controls:Vec<Setting>, pub error:Option<String>, pub notice:Option<String>, pub preferred_tag:Option<u8> }
fn byte(f:&Fields,t:u8)->Option<u8>{f.get(&t).filter(|v|v.len()==1).map(|v|v[0])}
fn spec(key:&str)->Result<([u8;2],[u8;2],&'static [u8]),String>{Ok(match key{
 "double"=>([1,0x20],[1,0x1f],&[1,2,3,4]),
 "triple"=>([1,0x26],[1,0x25],&[1,2,3,4]),
 "long"=>([0x2b,0x17],[0x2b,0x16],&[1,2,3,4]),
 "anc_cycle"=>([0x2b,0x19],[0x2b,0x18],&[1,2]),
 "swipe"=>([0x2b,0x1f],[0x2b,0x1e],&[1,2]),
 "latency"=>([0x2b,0x6c],[0x2b,0x6c],&[2]),
 "quality"=>([0x2b,0xa3],[0x2b,0xa2],&[1]),
 "language"=>([0x0c,2],[0x0c,1],&[1,2,3]),
 _=>return Err("未知 Studio 测试项目".into()),
})}
fn decode(key:&str,fields:Fields)->Extra{
 let slots:&[u8]=match key{"double"|"triple"|"long"=>&[1,2,4],"anc_cycle"=>&[1,2],"swipe"=>&[1],"latency"|"quality"=>&[2],_=>&[]};
 let controls=slots.iter().map(|&tag|{
  let value=byte(&fields,tag);
  let mut options=match key{
   // Tap action codes are device-reported. Unknown semantics stay numeric in UI.
   "double"|"triple"|"long" if tag!=4=>fields.get(&3).cloned().unwrap_or_default(),
   "double"|"triple"|"long"=>vec![0,255],
   "anc_cycle"=>vec![1,2,3,4],"swipe"=>vec![0,255],
   "latency"|"quality"=>vec![0,1],_=>vec![],
  };
  options.sort_unstable();options.dedup();
  if !value.is_some_and(|v|options.contains(&v)) || (key=="swipe"&&byte(&fields,2)!=value){options.clear()}
  // Long-tap has incompatible combined and split layouts upstream. A reported
  // action enumeration is mandatory for per-channel experiments.
  if key=="long"&&!fields.contains_key(&3){options.clear()}
  // Studio's long-press call action is not established by the shared tap map.
  if key=="long"&&tag==4{options.clear()}
  Setting{key:tag.to_string(),value,options,raw:Fields::new(),error:None}
 }).collect();
 Extra{key:key.into(),fields,controls,error:None,notice:None,preferred_tag:None}
}
pub(super) fn read_with<S:SettingSession>(s:&S,key:&str)->Result<Extra,String>{let(cmd,_,tags)=spec(key)?;Ok(decode(key,s.read_setting(cmd,tags)?))}
pub fn read(id:&str,key:&str)->Result<Extra,String>{spec(key)?;let(s,_,_,_)=session(id)?;read_with(&s,key)}
pub(super) fn cycle_snapshot(result:Result<Extra,String>)->Extra{result.unwrap_or_else(|error|Extra{key:"anc_cycle".into(),fields:Fields::new(),controls:vec![],error:Some(error),notice:None,preferred_tag:None})}
fn plan(before:&Extra,tag:u8,value:u8,expected:u8)->Result<Option<Vec<u8>>,String>{
 let(_,write,_)=spec(&before.key)?;
 let c=before.controls.iter().find(|c|c.key==tag.to_string()).ok_or("该字段仅供读取")?;
 if c.value!=Some(expected)||!c.options.contains(&expected)||!c.options.contains(&value){return Err("原值已变化、未知或目标未获设备支持；未写入，请重新读取".into())}
 if value==expected{return Ok(None)}
 let fields=match before.key.as_str(){"swipe"=>vec![(1,vec![value]),(2,vec![value])],"latency"|"quality"=>vec![(1,vec![value])],_=>vec![(tag,vec![value])]};
 Ok(Some(protocol::frame(write,&fields)))
}
fn set_with<S:SettingSession>(mut open:impl FnMut()->Result<S,String>,key:&str,tag:u8,value:u8,expected:u8,expected_fields:&Fields)->Result<Extra,String>{
 spec(key)?;
 if key=="language"{return Err("提示语言缺少可靠当前值协议，仅供读取".into())}
 if key=="anc_cycle"&&(![1,2].contains(&tag)||!(1..=4).contains(&value)){return Err("ANC 循环仅接受四种已知组合及字段 1 / 2；未写入".into())}
 let s=open()?;let before=read_with(&s,key)?;
 // Compare the complete displayed response, including sibling channels and
 // advertised actions. A phone-side change invalidates this user's selection.
 if &before.fields!=expected_fields{return Err("设备设置或可用动作已变化；本次未写入，请重新读取".into())}
 let Some(frame)=plan(&before,tag,value,expected)? else{return Ok(before)};
 let sent=s.send_setting(&frame);
 if key!="anc_cycle"{
  sent.as_ref().map_err(|e|format!("发送结果未知，可能已生效；请重新读取，不自动重发；{e}"))?;
 }
 // Latency uses one opcode for set and query and needs time to apply.
 if key=="latency"{std::thread::sleep(std::time::Duration::from_secs(1));}
 let reuse=sent.is_ok()&&key!="latency";
 let mut after=crate::bluetooth::readback(s,reuse,&mut open,|s|read_with(s,key))
  .map_err(|e|format!("回读失败，结果未知；请重新读取，不自动重发；{e}"))?;
 // A transport error alone is not permission to replay. Only an exact unchanged
 // fresh snapshot permits the alternate ANC field, and set_with rechecks it
 // again before sending. Tag 2 cannot recurse, so there are at most two writes.
 if key=="anc_cycle"&&tag==1&&after.fields==before.fields {
  if let Some(other)=before.controls.iter().find(|c|c.key=="2"&&c.value.is_some_and(|v|c.options.contains(&v)&&v!=value)&&c.options.contains(&value)){
   let mut alternate=set_with(open,key,2,value,other.value.unwrap(),&after.fields)
    .map_err(|e|format!("通道 1 回读未变化，已转入通道 2 尝试；{e}"))?;
   alternate.notice=Some("已通过备用通道保存并回读。".into());
   return Ok(alternate)
  }
 }
 let target=after.controls.iter().find(|c|c.key==tag.to_string());
 if !target.is_some_and(|c|c.value==Some(value)&&c.options.contains(&value)) {return Err("回读未确认目标值；请重新读取，不自动回滚或重发".into())}
 // The shared protocol documents mirrored ANC preferences. Only accept an
 // observed sibling transition to this exact target; never infer mirroring
 // from equal initial values or broaden this exception to gestures.
 if key!="swipe"{for c in before.controls.iter().filter(|c|c.key!=tag.to_string()){
  let actual=after.controls.iter().find(|a|a.key==c.key).and_then(|a|a.value);
  if actual==c.value{continue}
  if key=="anc_cycle"&&c.value.is_some_and(|v|(1..=4).contains(&v))&&actual==Some(value){
   after.notice=Some(format!("回读观察到通道 {} 也同步为本次目标组合；本次只发送了通道 {tag} 的一次设置。",c.key));
  }else{return Err("其他通道状态发生变化；请重新读取后核对".into())}
 }}
 if key=="anc_cycle"{after.preferred_tag=Some(tag);}
 Ok(after)
}
pub fn set(id:&str,key:&str,tag:u8,value:u8,expected:u8,expected_fields:&Fields)->Result<Extra,String>{set_with(||session(id).map(|s|s.0),key,tag,value,expected,expected_fields)}

#[cfg(test)]mod tests{
 use super::*;
 use std::{cell::RefCell,rc::Rc,collections::VecDeque};
 #[derive(Default)]struct Script{responses:VecDeque<Result<Fields,String>>,writes:Vec<Vec<u8>>,reads:Vec<[u8;2]>,opens:usize,fail_send:bool}
 struct Mock(Rc<RefCell<Script>>);
 impl SettingSession for Mock{
  fn read_setting(&self,cmd:[u8;2],_:&[u8])->Result<Fields,String>{let mut s=self.0.borrow_mut();s.reads.push(cmd);s.responses.pop_front().unwrap()}
  fn send_setting(&self,f:&[u8])->Result<(),String>{let mut s=self.0.borrow_mut();s.writes.push(f.to_vec());if s.fail_send{Err("timeout".into())}else{Ok(())}}
 }
 fn run(key:&str,tag:u8,value:u8,expected:u8,responses:Vec<Result<Fields,String>>,fail_send:bool)->(Result<Extra,String>,Rc<RefCell<Script>>){let expected_fields=responses.first().and_then(|r|r.as_ref().ok()).cloned().unwrap_or_default();let s=Rc::new(RefCell::new(Script{responses:responses.into(),fail_send,..Default::default()}));let result=set_with(||{s.borrow_mut().opens+=1;Ok(Mock(s.clone()))},key,tag,value,expected,&expected_fields);(result,s)}
 #[test]fn cycle_rejects_every_undefined_enum_and_invalid_tag_before_opening(){
  for value in 0..=255{if (1..=4).contains(&value){continue}let(r,s)=run("anc_cycle",1,value,3,vec![],false);assert!(r.is_err());assert_eq!(s.borrow().opens,0);assert!(s.borrow().writes.is_empty());}
  for tag in [0,3,4,255]{let(r,s)=run("anc_cycle",tag,2,3,vec![],false);assert!(r.is_err());assert_eq!(s.borrow().opens,0);}
 }
 #[test]fn mirrored_cycle_readback_is_observed_without_sending_a_second_write(){
  for tag in [1,2]{
   let(r,s)=run("anc_cycle",tag,4,3,vec![Ok([(1,vec![3]),(2,vec![3])].into()),Ok([(1,vec![4]),(2,vec![4])].into())],false);
   let after=r.unwrap();assert!(after.notice.unwrap().contains("同步"));let s=s.borrow();assert_eq!(s.writes.len(),1);assert_eq!(s.opens,1);assert_eq!(s.reads,vec![[0x2b,0x19];2]);
   assert_eq!(protocol::parse(&s.writes[0]).unwrap(),([0x2b,0x18],[(tag,vec![4])].into()));
  }
  // A newly appearing or malformed sibling is not evidence of mirroring.
  for before in [[(1,vec![3])].into(),[(1,vec![3]),(2,vec![9])].into()]{
   let(r,s)=run("anc_cycle",1,4,3,vec![Ok(before),Ok([(1,vec![4]),(2,vec![4])].into())],false);assert!(r.is_err());assert_eq!(s.borrow().writes.len(),1);
  }
  let(r,_)=run("double",1,4,1,vec![Ok([(1,vec![1]),(2,vec![1]),(3,vec![1,4])].into()),Ok([(1,vec![4]),(2,vec![4]),(3,vec![1,4])].into())],false);assert!(r.is_err());
 }
 #[test]fn cycle_reconnects_only_to_read_after_transport_loss(){
  let old:Fields=[(1,vec![3]),(2,vec![3])].into();
  let new:Fields=[(1,vec![4]),(2,vec![4])].into();
  for recovered in [Ok(new),Err("timeout".into())]{
   let success=recovered.is_ok();
   let(r,s)=run("anc_cycle",1,4,3,vec![Ok(old.clone()),Err("disconnected".into()),recovered],false);
   assert_eq!(r.is_ok(),success);assert_eq!(s.borrow().opens,2);assert_eq!(s.borrow().writes.len(),1);
  }
 }
 #[test]fn cycle_read_failure_is_local_and_does_not_offer_defaults(){
  let snapshot=cycle_snapshot(Err("timeout".into()));assert_eq!(snapshot.key,"anc_cycle");assert!(snapshot.controls.is_empty());assert!(snapshot.fields.is_empty());assert_eq!(snapshot.error.as_deref(),Some("timeout"));
 }
 #[test]fn cycle_tries_field_two_only_after_unchanged_readback_and_fresh_precheck(){
  let old:Fields=[(1,vec![3]),(2,vec![3])].into();let new:Fields=[(1,vec![4]),(2,vec![4])].into();
  for fail_send in [false,true]{
   let(r,s)=run("anc_cycle",1,4,3,vec![Ok(old.clone()),Ok(old.clone()),Ok(old.clone()),Ok(new.clone())],fail_send);
   let result=r.unwrap();assert_eq!(result.preferred_tag,Some(2));assert!(result.notice.unwrap().contains("备用通道"));
   let s=s.borrow();assert_eq!(s.opens,if fail_send{4}else{2});assert_eq!(s.writes.len(),2);
   for(i,tag)in[1,2].into_iter().enumerate(){assert_eq!(protocol::parse(&s.writes[i]).unwrap(),([0x2b,0x18],[(tag,vec![4])].into()));}
  }
 }
 #[test]fn cycle_never_falls_back_on_uncertainty_changed_state_or_success(){
  let old:Fields=[(1,vec![3]),(2,vec![3])].into();let new:Fields=[(1,vec![4]),(2,vec![4])].into();
  for after in [Err("timeout".into()),Ok(Fields::new()),Ok([(1,vec![3]),(2,vec![1])].into())]{
   let(r,s)=run("anc_cycle",1,4,3,vec![Ok(old.clone()),after],true);assert!(r.is_err());assert_eq!(s.borrow().writes.len(),1);
  }
  let(r,s)=run("anc_cycle",1,4,3,vec![Ok(old.clone()),Ok(new.clone())],true);assert!(r.is_ok());assert_eq!(s.borrow().writes.len(),1);
  // A phone-side change between unchanged readback and fallback precheck blocks the second write.
  let(r,s)=run("anc_cycle",1,4,3,vec![Ok(old.clone()),Ok(old.clone()),Ok(new)],false);assert!(r.is_err());assert_eq!(s.borrow().writes.len(),1);
  // Both attempts can fail to take effect; never loop back to field 1.
  let(r,s)=run("anc_cycle",1,4,3,vec![Ok(old.clone()),Ok(old.clone()),Ok(old.clone()),Ok(old.clone())],false);assert!(r.is_err());assert_eq!(s.borrow().writes.len(),2);
  // Unknown/missing alternate fields never authorize a speculative write.
  let unknown_alternates:[Fields;2]=[[(1,vec![3])].into(),[(1,vec![3]),(2,vec![9])].into()];
  for old in unknown_alternates{let(r,s)=run("anc_cycle",1,4,3,vec![Ok(old.clone()),Ok(old)],false);assert!(r.is_err());assert_eq!(s.borrow().writes.len(),1);}
 }
 #[test]fn phone_side_changes_block_writes_even_when_target_is_unchanged(){
  let displayed:Fields=[(1,vec![1]),(2,vec![1]),(3,vec![0,1,3,4,255])].into();
  for (tag,data) in [(2,vec![3]),(3,vec![0,1,3]),(4,vec![0])]{
   let mut fresh=displayed.clone();fresh.insert(tag,data);
   let s=Rc::new(RefCell::new(Script{responses:vec![Ok(fresh)].into(),..Default::default()}));
   let r=set_with(||Ok(Mock(s.clone())),"double",1,3,1,&displayed);
   assert!(r.err().unwrap().contains("本次未写入"));assert!(s.borrow().writes.is_empty());
  }
 }
 #[test]fn cycle_roundtrip_and_manual_restore_preserve_the_other_channel(){
  for old in 1..=4{for new in 1..=4{
   let before:Fields=[(1,vec![old]),(2,vec![3])].into();
   let after:Fields=[(1,vec![new]),(2,vec![3])].into();
   let(r,s)=run("anc_cycle",1,new,old,vec![Ok(before.clone()),Ok(after.clone())],false);
   assert!(r.is_ok());assert_eq!(s.borrow().writes.len(),usize::from(old!=new));
   let(r,s)=run("anc_cycle",1,old,new,vec![Ok(after),Ok(before)],false);
   assert!(r.is_ok());assert_eq!(s.borrow().writes.len(),usize::from(old!=new));
  }}
 }
 #[test]fn sibling_change_missing_target_and_long_call_never_confirm(){
  for after in [[(1,vec![2]),(2,vec![4])].into(),[(2,vec![3])].into()]{
   let(r,s)=run("anc_cycle",1,2,3,vec![Ok([(1,vec![3]),(2,vec![3])].into()),Ok(after)],false);
   assert!(r.is_err());assert_eq!(s.borrow().writes.len(),1);
  }
  let(r,s)=run("long",4,255,0,vec![Ok([(1,vec![0]),(3,vec![0,10,255]),(4,vec![0])].into())],false);
  assert!(r.is_err());assert!(s.borrow().writes.is_empty());
 }
 #[test]fn shared_packets_preserve_other_channels(){
  for(key,cmd)in[("double",[1,0x1f]),("triple",[1,0x25]),("long",[0x2b,0x16])]{
   let before=[(1,vec![1]),(2,vec![4]),(3,vec![0,1,3,4,255])].into();
   let after=[(1,vec![3]),(2,vec![4]),(3,vec![0,1,3,4,255])].into();
   let(r,s)=run(key,1,3,1,vec![Ok(before),Ok(after)],false);assert!(r.is_ok());let s=s.borrow();assert_eq!(s.opens,1);assert_eq!(s.writes.len(),1);assert_eq!(protocol::parse(&s.writes[0]).unwrap(),(cmd,[(1,vec![3])].into()));
  }
 }
 #[test]fn binary_cycle_and_swipe_packet_shapes(){
  for(key,tag,old,new,cmd,fields)in[("latency",2,0,1,[0x2b,0x6c],vec![(1,vec![1])]),("quality",2,1,0,[0x2b,0xa2],vec![(1,vec![0])]),("anc_cycle",2,1,4,[0x2b,0x18],vec![(2,vec![4])]),("swipe",1,0,255,[0x2b,0x1e],vec![(1,vec![255]),(2,vec![255])])]{
   let mut before:Fields=[(tag,vec![old])].into();let mut after:Fields=[(tag,vec![new])].into();if key=="swipe"{before.insert(2,vec![old]);after.insert(2,vec![new]);}
   let(r,s)=run(key,tag,new,old,vec![Ok(before),Ok(after)],false);assert!(r.is_ok());assert_eq!(protocol::parse(&s.borrow().writes[0]).unwrap(),(cmd,fields.into_iter().collect()));
  }
 }
 #[test]fn unknown_stale_unreported_and_asymmetric_states_never_write(){
  for(key,tag,value,expected,f)in[("double",1,3,1,[(1,vec![1])].into()),("double",1,3,0,[(1,vec![1]),(3,vec![1,3])].into()),("long",1,3,0,[(1,vec![0]),(2,vec![0])].into()),("swipe",1,255,0,[(1,vec![0]),(2,vec![255])].into()),("quality",2,0,9,[(2,vec![9])].into())]{let(r,s)=run(key,tag,value,expected,vec![Ok(f)],false);assert!(r.is_err());assert!(s.borrow().writes.is_empty());}
  for key in ["language","power_off","firmware"]{let(r,s)=run(key,1,1,0,vec![],false);assert!(r.is_err());assert_eq!(s.borrow().opens,0);}
 }
 #[test]fn no_op_and_uncertain_writes_are_never_replayed(){
  let(r,s)=run("latency",2,0,0,vec![Ok([(2,vec![0])].into())],false);assert!(r.is_ok());assert!(s.borrow().writes.is_empty());assert_eq!(s.borrow().opens,1);
  for response in [Ok([(2,vec![0])].into()),Ok(Fields::new()),Err("timeout".into())]{let(r,s)=run("latency",2,1,0,vec![Ok([(2,vec![0])].into()),response],false);assert!(r.is_err());assert_eq!(s.borrow().writes.len(),1);assert_eq!(s.borrow().opens,2);}
  let(r,s)=run("latency",2,1,0,vec![Ok([(2,vec![0])].into())],true);assert!(r.is_err());assert_eq!(s.borrow().writes.len(),1);assert_eq!(s.borrow().opens,1);
 }
}
