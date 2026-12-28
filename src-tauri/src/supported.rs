//! Source-backed profiles. Names select a candidate; only a verified product
//! identity and a valid fresh state can authorize a single confirmed setting.
use crate::{bluetooth::{self, Reading, Session}, catalog::{self, Profile}, protocol::{self, Fields}};
#[path="choice.rs"] mod choice;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Clone,Serialize)]
pub struct State { pub key: String, pub fields: Fields, pub error: Option<String> }
#[derive(Clone,Serialize)]
pub struct Control { pub key:String, pub value:Option<u8>, pub options:Vec<u8> }
#[derive(Clone,Serialize)]
pub struct Snapshot { pub reading: Reading, pub states: Vec<State>, pub peers: Vec<crate::freeclip::Peer>, pub peers_complete: bool, pub peers_error: Option<String>, pub controls:Vec<Control>, pub identity_verified:bool }
#[derive(Clone,Serialize)]
pub struct Update { pub state:State, pub controls:Vec<Control>, pub sampled:u64 }
fn text(f: &Fields, tag: u8) -> Option<String> {
    let value=std::str::from_utf8(f.get(&tag)?).ok()?.trim_end_matches('\0');
    (!value.is_empty() && value.len()<=128 && !value.chars().any(char::is_control)).then(||value.into())
}
fn identity(p:&Profile, f:&Fields)->Result<(String,String,Option<crate::appearance::Identity>,bool),String> {
    let model=text(f,15).ok_or("未取得有效型号，停止后续读取")?;
    let firmware=text(f,7).ok_or("未取得有效固件版本，停止后续读取")?;
    if p.model.as_ref().is_some_and(|m|m!=&model){return Err("设备型号与所选机型不符，停止读取".into())}
    let appearance=crate::appearance::decode(f);
    // If a precise identity is available, reject conflicting profiles even when
    // the Bluetooth name was changed. Unknown identity never unlocks writes.
    if let Some(a)=&appearance {
        if !p.resource_ids.is_empty() && !p.resource_ids.contains(&a.model_id) {return Err("设备产品身份与机型不符，停止读取".into())}
        if let Some(other)=catalog::profiles().iter().find(|other|other.resource_ids.contains(&a.model_id)) {
            // Eyewear 3 is documented to advertise the first-generation name.
            // Both candidate profiles expose battery only; this is not a write grant.
            if other.kind!=p.kind && !(p.kind=="eyewear"&&other.kind=="eyewear3"){return Err("设备名称与产品身份不一致，停止读取".into())}
        }
    }
    // Known protocol prefixes cannot be impersonated by a name-only profile.
    if let Some(other)=catalog::profiles().iter().find(|other|other.model.as_ref()==Some(&model)) {
        if other.kind!=p.kind && !(p.kind=="freeclip2collector" && model=="BTFT0027") {return Err("设备型号属于另一机型，停止读取".into())}
    }
    let precise=appearance.as_ref().is_some_and(|a|p.resource_ids.contains(&a.model_id));
    // In particular BTFT0027 is shared by FreeClip 2 and its collector edition.
    // An exact-looking prefix without the validated product code is read-only.
    Ok((model,firmware,appearance,precise))
}
fn connected_profile(id:&str)->Result<&'static Profile,String> {
    let device=bluetooth::devices()?.into_iter().find(|d|d.id==id&&d.connected).ok_or("请先在 Windows 蓝牙设置中连接设备")?;
    let p=catalog::by_kind(&device.kind).filter(|p|p.extended()).ok_or("此入口仅用于扩展机型")?;
    crate::diagnostics::record("device_profile",serde_json::json!({"kind":p.kind,"channel":p.port,"windowsConnected":device.connected}));
    Ok(p)
}
fn identity_session(id:&str)->Result<(&'static Profile,Session,Reading,bool),String> {
    let p=connected_profile(id)?;
    let (session,reading,verified)=identify(id,p)?;
    Ok((p,session,reading,verified))
}
fn identify(id:&str,p:&Profile)->Result<(Session,Reading,bool),String> {
    if p.choice(){return Err("荣耀亲选设备仅支持读取电量和降噪模式".into())}
    let s=Session::open_profile(id,p.port,p.settle_ms)?;
    let f=s.read([1,7],&[2,7,10,15,25])?;
    let result=identity(p,&f);
    crate::diagnostics::record("device_identity",serde_json::json!({"kind":p.kind,"accepted":result.is_ok(),"verified":result.as_ref().map(|v|v.3).unwrap_or(false)}));
    let (model,firmware,appearance,verified)=result?;
    let reading=Reading{model,firmware,appearance,battery:[None;4],charging:None,eq:None,presets:vec![],sampled:crate::events::now()};
    Ok((s,reading,verified))
}
fn open(id:&str,p:&Profile)->Result<(Session,Reading,bool),String> {
    let(s,mut reading,verified)=identify(id,p)?;
    reading=crate::device_io::battery(id,||{let b=s.read([1,8],&[1,2,3])?;
    let mut battery=crate::events::battery(&b,p.tws());
    if p.form=="glasses" {battery[3]=None;}
    reading.battery=battery;reading.charging=crate::events::charging(&b);reading.sampled=crate::events::now();Ok(reading)})?;
    Ok((s,reading,verified))
}
// The caller has just enumerated this connected device for the basic read.
// Writes and their readbacks always re-enumerate via identity_session.
pub fn read(id:&str,p:&Profile)->Result<Reading,String>{
    if p.choice(){return choice::read(id,p)}
    let(_,reading,_)=open(id,p)?;Ok(reading)
}
fn query(key:&str)->Option<([u8;2],&'static [u8])>{Some(match key{
    "anc"=>([0x2b,0x2a],&[1,2]), "eq"=>([0x2b,0x4a],&[1,2,3]),
    "auto_pause"=>([0x2b,0x11],&[1]), "dual"=>([0x2b,0x2f],&[1]),
    "latency"=>([0x2b,0x6c],&[2]), "quality"=>([0x2b,0xa3],&[1]),
    "double"|"power"=>([1,0x20],&[1,2]), "triple"=>([1,0x26],&[1,2]),
    "long"=>([0x2b,0x17],&[1,2]), "swipe"=>([0x2b,0x1f],&[1,2]),
    "language"=>([0x0c,2],&[1,2]), _=>return None,
})}
fn states(p:&Profile,mut read:impl FnMut([u8;2],&[u8])->Result<Fields,String>)->(Vec<State>,bool){
    let mut stopped=false;
    let readonly=|key:&&String|["long","language","power"].contains(&key.as_str());
    let ordered=p.features.iter().filter(|key|!readonly(key)).chain(p.features.iter().filter(readonly));
    let values=ordered.filter_map(|key|query(key).map(|q|(key,q))).map(|(key,(cmd,tags))|{
        if stopped{return State{key:key.clone(),fields:Fields::new(),error:Some("未读取：前一查询失败，请稍后重试".into())}}
        match read(cmd,tags){
            Ok(fields)=>State{key:key.clone(),fields,error:None},
            Err(e)=>{stopped=true;State{key:key.clone(),fields:Fields::new(),error:Some(e)}}
        }
    }).collect();
    (values,stopped)
}
pub fn probe(id:&str)->Result<Snapshot,String>{
    let p=connected_profile(id)?;
    if p.choice(){return choice::probe(id,p)}
    let(s,mut reading,identity_verified)=open(id,p)?;
    let(states,stopped)=states(p,|cmd,tags|s.read(cmd,tags));
    if let Some(eq)=states.iter().find(|v|v.key=="eq"&&v.error.is_none()) {
        reading.eq=eq.fields.get(&2).filter(|v|v.len()==1).map(|v|v[0]);
        reading.presets=eq.fields.get(&3).cloned().unwrap_or_default();
    }
    let controls=states.iter().flat_map(|state|controls(p,state,identity_verified)).collect();
    let(peers,peers_complete,peers_error)=if p.has("dual")&&!stopped {
        match crate::freeclip::peer_listing_from_session(s){Ok(p)=>(p.peers,p.complete,p.notice),Err(e)=>(vec![],false,Some(e))}
    }else{(vec![],false,if p.has("dual"){Some("未读取：状态查询已停止".into())}else{None})};
    Ok(Snapshot{reading,states,peers,peers_complete,peers_error,controls,identity_verified})
}

fn byte(f:&Fields,tag:u8)->Option<u8>{f.get(&tag).filter(|v|v.len()==1).map(|v|v[0])}
fn anc(f:&Fields)->Option<(u8,u8)>{let v=f.get(&1).filter(|v|v.len()==2)?;Some((v[1],v[0]))}
fn mapped(map:&BTreeMap<u8,String>)->Vec<u8>{map.keys().copied().collect()}
fn control(key:&str,value:Option<u8>,mut options:Vec<u8>,verified:bool)->Control{
    options.sort_unstable();options.dedup();
    if !verified||!value.is_some_and(|v|options.contains(&v)){options.clear()}
    Control{key:key.into(),value,options}
}
fn reported_options(map:&BTreeMap<u8,String>,f:&Fields,required:bool)->Vec<u8>{
    // If a device supplies its list, it narrows the documented model whitelist.
    // Modern EQ can report custom-only states; an absent list grants nothing.
    match f.get(&3){Some(values)=>mapped(map).into_iter().filter(|v|values.contains(v)).collect(),None if !required=>mapped(map),None=>vec![]}
}
fn controls(p:&Profile,state:&State,verified:bool)->Vec<Control>{
    let f=&state.fields;let verified=verified&&state.error.is_none();
    if crate::clip2::SOURCES.contains(&state.key.as_str()) {
        return crate::clip2::values(&state.key,f).into_iter().map(|(key,value,options)|control(key,value,options,verified&&p.kind=="freeclip2")).collect();
    }
    match state.key.as_str(){
        "anc"=>{
            let pair=anc(f);let mode=pair.map(|v|v.0);let level=pair.map(|v|v.1);
            let mut out=vec![control("anc_mode",mode,mapped(&p.anc_modes),verified)];
            let levels=if mode==Some(1){&p.anc_levels}else if mode==Some(2){&p.awareness_levels}else{return out};
            if !levels.is_empty(){out.push(control("anc_level",level,mapped(levels),verified))}out
        },
        "eq"=>vec![control("eq",byte(f,2),reported_options(&p.eq_presets,f,true),verified&&byte(f,1)==Some(1))],
        "auto_pause"|"dual"=>vec![control(&state.key,byte(f,1),vec![0,1],verified)],
        "latency"|"quality"=>vec![control(&state.key,byte(f,2),vec![0,1],verified)],
        "double"|"triple"=>{
            let map=if state.key=="double"{&p.double_actions}else{&p.triple_actions};
            let options=reported_options(map,f,false);
            [("left",1),("right",2)].into_iter().map(|(side,tag)|control(&format!("{}_{}",state.key,side),byte(f,tag),options.clone(),verified)).collect()
        },
        "swipe"=>{
            let left=byte(f,1);let right=byte(f,2);
            vec![control("swipe",if left==right{left}else{None},mapped(&p.swipe_actions),verified)]
        },
        _=>vec![],
    }
}
fn state_key(key:&str)->Option<&'static str>{if let Some(source)=crate::clip2::source(key){return Some(source)}Some(match key{
    "anc_mode"|"anc_level"=>"anc", "eq"=>"eq", "auto_pause"=>"auto_pause", "dual"=>"dual",
    "latency"=>"latency", "quality"=>"quality", "double_left"|"double_right"=>"double",
    "triple_left"|"triple_right"=>"triple", "swipe"=>"swipe", _=>return None,
})}
fn supports(p:&Profile,source:&str)->bool{!p.choice()&&(p.has(source)||(p.kind=="freeclip2"&&crate::clip2::SOURCES.contains(&source)))}
fn read_state(s:&Session,source:&str)->Result<Fields,String>{
    if crate::clip2::SOURCES.contains(&source){return crate::clip2::read(s,source)}
    let(cmd,tags)=query(source).ok_or("未知读取命令")?;s.read(cmd,tags)
}
pub fn probe_clip2_extra(id:&str,key:&str)->Result<Update,String>{
    if !crate::clip2::SOURCES.contains(&key){return Err("未知测试功能".into())}
    let(p,s,_,verified)=identity_session(id)?;
    if p.kind!="freeclip2"||!verified{return Err("此测试仅支持产品身份已确认的标准版 FreeClip 2".into())}
    let result=read_state(&s,key);
    let state=match result {Ok(fields)=>State{key:key.into(),fields,error:None},Err(error)=>State{key:key.into(),fields:Fields::new(),error:Some(error)}};
    let controls=controls(p,&state,verified);
    crate::diagnostics::record("clip2_feature_read",serde_json::json!({"feature":key,"success":state.error.is_none(),"controls":controls,"failure":state.error.as_ref().map(|e|crate::diagnostics::failure(e))}));
    Ok(Update{state,controls,sampled:crate::events::now()})
}
fn plan(p:&Profile,before:&State,verified:bool,key:&str,value:u8,expected:u8,expected_mode:Option<u8>)->Result<Option<Vec<u8>>,String>{
    if !verified{return Err("产品身份尚未确认，仅可读取；本次未发送写入".into())}
    if state_key(key)!=Some(before.key.as_str())||!supports(p,&before.key){return Err("此机型未收录该控制；本次未发送写入".into())}
    let current=controls(p,before,true).into_iter().find(|c|c.key==key).ok_or("此控制尚未确认可写")?;
    if current.value!=Some(expected){return Err("设备状态已变化，请先刷新；本次未发送写入".into())}
    if !current.options.contains(&expected)||!current.options.contains(&value){return Err("原值或目标未被当前设备及机型证据确认；本次未发送写入".into())}
    if key=="anc_level"&&anc(&before.fields).map(|v|Some(v.0))!=Some(expected_mode){return Err("降噪模式已变化或未确认，请刷新后再修改档位；本次未发送写入".into())}
    if value==expected{return Ok(None)}
    if crate::clip2::source(key).is_some(){return crate::clip2::write(key,value).map(Some)}
    let (cmd,fields)=match key{
        "anc_mode"=>{
            let level=match value{0=>0,1=>p.anc_default.ok_or("降噪默认档位未确认")?,2=>p.awareness_default.ok_or("通透默认档位未确认")?,_=>return Err("未知降噪模式".into())};
            ([0x2b,4],vec![(1,vec![value,level])])
        },
        "anc_level"=>([0x2b,4],vec![(1,vec![expected_mode.ok_or("缺少当前模式")?,value])]),
        "eq"=>([0x2b,0x49],vec![(1,vec![value])]),
        "auto_pause"=>([0x2b,0x10],vec![(1,vec![value])]),
        "dual"=>([0x2b,0x2e],vec![(1,vec![value])]),
        "latency"=>([0x2b,0x6c],vec![(1,vec![value])]),
        "quality"=>([0x2b,0xa2],vec![(1,vec![value])]),
        "double_left"|"double_right"=>([1,0x1f],vec![(if key.ends_with("left"){1}else{2},vec![value])]),
        "triple_left"|"triple_right"=>([1,0x25],vec![(if key.ends_with("left"){1}else{2},vec![value])]),
        "swipe"=>([0x2b,0x1e],vec![(1,vec![value]),(2,vec![value])]),
        _=>return Err("不支持该设置".into()),
    };
    Ok(Some(protocol::frame(cmd,&fields)))
}
// A failed send may have delivered the command. No retry, rollback, cached
// success or acknowledgement is allowed to stand in for a fresh readback.
fn confirm_once<T>(write:impl FnOnce()->Result<(),String>,readback:impl FnOnce()->Result<T,String>,matches:impl FnOnce(&T)->bool)->Result<T,String>{
    write().map_err(|e|format!("写入结果未知，可能已生效；请只读刷新，不要重复写入；{e}"))?;
    let after=readback().map_err(|e|format!("写入后回读失败，结果未知，可能已生效；请只读刷新；{e}"))?;
    if !matches(&after){return Err("回读与目标不一致，结果未确认；请只读刷新，不自动重试或回滚".into())}Ok(after)
}
fn same_identity(before:&Reading,after:&Reading)->bool{
    before.model==after.model&&before.firmware==after.firmware&&before.appearance==after.appearance
}
pub fn set(id:&str,key:&str,value:u8,expected:u8,expected_mode:Option<u8>)->Result<Update,String>{
    let started=std::time::Instant::now();
    let result=set_inner(id,key,value,expected,expected_mode);
    // Only known setting identifiers and numeric enums, never device identifiers.
    crate::diagnostics::record("setting_result",serde_json::json!({"setting":if state_key(key).is_some(){key}else{"unknown"},"target":value,"expected":expected,"elapsedMs":started.elapsed().as_millis(),"success":result.is_ok(),"failure":result.as_ref().err().map(|e|crate::diagnostics::failure(e))}));
    result
}
fn set_inner(id:&str,key:&str,value:u8,expected:u8,expected_mode:Option<u8>)->Result<Update,String>{
    let source=state_key(key).ok_or("未知设置")?;
    let(p,s,before_identity,verified)=identity_session(id)?;
    if !verified||!supports(p,source){return Err("身份或机型能力尚未确认，仅可读取".into())}
    let before=State{key:source.into(),fields:read_state(&s,source)?,error:None};
    let Some(frame)=plan(p,&before,verified,key,value,expected,expected_mode)? else{
        return Ok(Update{controls:controls(p,&before,true),state:before,sampled:crate::events::now()})
    };
    let reuse=query(source).is_some_and(|(cmd,_)|frame.get(4..6)!=Some(&cmd[..]));
    let sent=s.send(&frame);
    confirm_once(||sent,||{
        let fields=bluetooth::readback(s,reuse,||{
            let(after_profile,after_session,after_identity,after_verified)=identity_session(id)?;
            if !after_verified||after_profile.kind!=p.kind||!same_identity(&before_identity,&after_identity){
                return Err("回读时设备身份发生变化".into())
            }
            Ok(after_session)
        },|session|read_state(session,source))?;
        let state=State{key:source.into(),fields,error:None};
        if crate::clip2::SOURCES.contains(&source){crate::diagnostics::record("clip2_setting_readback",serde_json::json!({"setting":key,"controls":controls(p,&state,true)}));}
        Ok(Update{controls:controls(p,&state,true),state,sampled:crate::events::now()})
    },|after|{
        after.controls.iter().any(|c|c.key==key&&c.value==Some(value)&&c.options.contains(&value))
        &&(key!="anc_level"||anc(&after.state.fields).map(|v|Some(v.0))==Some(expected_mode))
    }).map_err(|e|format!("{e}；原值 {expected}，目标 {value}"))
}

#[cfg(test)] mod tests {
    use super::*;
    fn info(model:&str,id:&str)->Fields {[(15,model.as_bytes().to_vec()),(7,b"6.0.0".to_vec()),(10,format!("{model}-{id}").into_bytes()),(2,vec![u8::from_str_radix(&id[2..4],16).unwrap(),u8::from_str_radix(&id[4..],16).unwrap()]),(25,vec![2])].into()}
    #[test] fn honor_aliases_route_to_4i_without_granting_writes(){
        for name in ["HONOR Earbuds 2", "HONOR Earbuds 2 SE", "HONOR Earbuds 2 Lite"] {
            let profile=catalog::by_name(name).unwrap();
            assert_eq!((profile.kind.as_str(),profile.port),("buds4i",16));
            assert!(!profile.choice());
            assert!(!identity(profile,&info("UNKNOWN","00000A")).unwrap().3);
            assert!(identity(profile,&info("BTFT0027","000167")).is_err());
            let before=state("anc",[(1,vec![0,1])].into());
            assert!(controls(profile,&before,false).iter().all(|c|c.options.is_empty()));
            assert!(plan(profile,&before,false,"anc_mode",0,1,None).is_err());
        }
    }
    #[test] fn identity_rejects_renamed_and_conflicting_devices(){
        let p=catalog::by_kind("buds7").unwrap();
        assert!(identity(p,&info("BTFTTEST","000174")).is_ok());
        assert!(identity(p,&info("BTFTTEST","000163")).is_err());
        assert!(identity(p,&info("BTFT0017","000151")).is_err());
        assert!(identity(p,&Fields::new()).is_err());
        let mut malformed=info("BTFTTEST","000174");malformed.insert(7,vec![255]);assert!(identity(p,&malformed).is_err());
        assert!(identity(catalog::by_kind("freeclip2collector").unwrap(),&info("BTFT0027","000173")).is_ok());
        assert!(identity(catalog::by_kind("freeclip2").unwrap(),&info("BTFT0027","000173")).is_err());
    }
    #[test] fn probing_is_bounded_and_stops_on_transport_failure(){
        let p=catalog::by_kind("buds5i").unwrap();let mut calls=0;
        let (values,stopped)=states(p,|_,_|{calls+=1;if calls==2{Err("timeout".into())}else{Ok([(1,vec![0])].into())}});
        assert!(stopped);assert_eq!(calls,2);assert!(values[0].error.is_none());assert!(values[1..].iter().all(|v|v.error.is_some()));
    }
    #[test] fn model_profiles_only_issue_documented_read_queries(){
        for p in catalog::profiles().iter().filter(|p|p.extended()&&!p.choice()) {
            let (values,stopped)=states(p,|cmd,tags|{let frame=crate::protocol::query(cmd,tags);let(_,fields)=crate::protocol::parse(&frame).unwrap();assert!(fields.values().all(Vec::is_empty));Ok(Fields::new())});
            assert!(!stopped);assert_eq!(values.len(),p.features.len());
        }
        assert!(query("firmware_update").is_none());assert!(query("unpair").is_none());
    }
    fn state(key:&str,fields:Fields)->State{State{key:key.into(),fields,error:None}}
    fn p(kind:&str)->&'static Profile{catalog::by_kind(kind).unwrap()}
    #[test]fn clip2_extensions_require_exact_product_fresh_complete_state_and_known_enums(){
        let spatial=state("spatial",[(1,vec![24]),(2,vec![0]),(3,vec![0])].into());
        for kind in ["freeclip","freeclip2collector","buds7i"]{assert!(plan(p(kind),&spatial,true,"spatial_mode",1,0,None).is_err());}
        assert!(plan(p("freeclip2"),&spatial,false,"spatial_mode",1,0,None).is_err());
        assert!(plan(p("freeclip2"),&spatial,true,"spatial_mode",2,1,None).is_err());
        assert!(plan(p("freeclip2"),&spatial,true,"spatial_mode",3,0,None).is_err());
        assert_eq!(plan(p("freeclip2"),&spatial,true,"spatial_mode",1,0,None).unwrap().unwrap(),crate::clip2::write("spatial_mode",1).unwrap());
        assert!(plan(p("freeclip2"),&spatial,true,"spatial_mode",0,0,None).unwrap().is_none());
        let failed=State{error:Some("read failed".into()),..spatial};assert!(plan(p("freeclip2"),&failed,true,"spatial_mode",1,0,None).is_err());
        let ack=state("head_motion",[(0x7f,vec![0])].into());assert!(plan(p("freeclip2"),&ack,true,"head_motion_enabled",1,0,None).is_err());
        for source in crate::clip2::SOURCES{assert!(!p("freeclip2").has(source),"new probes must stay manually requested");}
    }
    #[test] fn product_identity_is_required_and_partial_or_generic_codes_never_unlock(){
        assert!(identity(p("buds7"),&info("BTFTTEST","000174")).unwrap().3);
        let mut partial=info("BTFTTEST","000174");partial.remove(&25);
        assert!(!identity(p("buds7"),&partial).unwrap().3);
        assert!(!identity(p("buds7"),&info("BTFTTEST","00000A")).unwrap().3);
        let mut model_only:Fields=[(15,b"BTFT0027".to_vec()),(7,b"6.0".to_vec())].into();
        assert!(!identity(p("freeclip2"),&model_only).unwrap().3);
        assert!(!identity(p("freeclip2collector"),&model_only).unwrap().3);
        model_only.insert(2,vec![0,0]);assert!(!identity(p("freeclip2"),&model_only).unwrap().3);
        assert!(!identity(p("freeclip2collector"),&model_only).unwrap().3);
        // Eyewear 3 can advertise the older name, but its empty candidate has no writes.
        assert!(!identity(p("eyewear"),&info("BTFTGLASS","000139")).unwrap().3);
        assert!(identity(p("eyewear3"),&info("BTFTGLASS","000139")).unwrap().3);
    }
    #[test] fn no_setting_is_enabled_by_name_missing_or_failed_state(){
        for profile in catalog::profiles().iter().filter(|p|p.extended()){
            for key in &profile.features{
                for fields in [Fields::new(),[(1,vec![1]),(2,vec![1])].into()]{
                    let candidate=state(key,fields);
                    assert!(controls(profile,&candidate,false).iter().all(|c|c.options.is_empty()));
                    let failed=State{error:Some("timeout".into()),..candidate};
                    assert!(controls(profile,&failed,true).iter().all(|c|c.options.is_empty()));
                }
            }
        }
    }
    #[test] fn stale_state_unknown_original_and_unsupported_controls_do_not_write(){
        let before=state("auto_pause",[(1,vec![0])].into());
        assert!(plan(p("buds7"),&before,false,"auto_pause",1,0,None).is_err());
        assert!(plan(p("buds7"),&before,true,"auto_pause",0,1,None).is_err());
        assert!(plan(p("buds7"),&before,true,"auto_pause",2,0,None).is_err());
        assert!(plan(p("freearc"),&before,true,"auto_pause",1,0,None).is_err());
        assert!(plan(p("buds7"),&state("auto_pause",[(1,vec![9])].into()),true,"auto_pause",0,9,None).is_err());
        assert!(state_key("long_left").is_none());assert!(state_key("language").is_none());assert!(state_key("unpair").is_none());
    }
    #[test] fn boolean_controls_are_no_op_or_single_known_command(){
        for (key,tag,command) in [("auto_pause",1,[0x2b,0x10]),("dual",1,[0x2b,0x2e]),("latency",2,[0x2b,0x6c]),("quality",2,[0x2b,0xa2])]{
            let before=state(key,[(tag,vec![0])].into());
            assert!(plan(p("buds7i"),&before,true,key,0,0,None).unwrap().is_none());
            let frame=plan(p("buds7i"),&before,true,key,1,0,None).unwrap().unwrap();
            assert_eq!(protocol::parse(&frame).unwrap(),(command,[(1,vec![1])].into()));
            let ack=state(key,[(0x7f,vec![0])].into());assert!(controls(p("buds7i"),&ack,true)[0].options.is_empty());
        }
    }
    #[test] fn eq_uses_model_specific_presets_and_device_reported_support(){
        let before=state("eq",[(1,vec![1]),(2,vec![0]),(3,vec![0,1,2,3,9,201])].into());
        assert_eq!(controls(p("buds6"),&before,true)[0].options,vec![0,2,3,9]);
        assert!(controls(p("buds7"),&before,true)[0].options.is_empty());
        assert!(plan(p("buds6"),&before,true,"eq",201,0,None).is_err());
        let frame=plan(p("buds6"),&before,true,"eq",2,0,None).unwrap().unwrap();
        assert_eq!(protocol::parse(&frame).unwrap(),([0x2b,0x49],[(1,vec![2])].into()));
        for fields in [[(2,vec![0]),(3,vec![0,2])].into(),[(1,vec![1]),(2,vec![0])].into(),[(1,vec![1]),(2,vec![100]),(3,vec![0,2,100])].into()]{
            assert!(controls(p("buds6"),&state("eq",fields),true)[0].options.is_empty());
        }
        let clip=state("eq",[(1,vec![1]),(2,vec![1]),(3,vec![1,2,3,9,10])].into());
        assert_eq!(controls(p("freeclip2"),&clip,true)[0].options,vec![1,3,9,10]);
    }
    #[test] fn anc_respects_model_levels_transparency_and_expected_mode(){
        let before=state("anc",[(1,vec![1,1])].into());
        assert_eq!(controls(p("buds6"),&before,true)[0].options,vec![0,1]);
        assert!(plan(p("buds6"),&before,true,"anc_mode",2,1,None).is_err());
        assert!(plan(p("buds6"),&before,true,"anc_level",2,1,Some(1)).is_err());
        assert!(plan(p("buds7i"),&before,true,"anc_level",2,1,None).is_err());
        assert!(plan(p("buds7i"),&before,true,"anc_level",2,1,Some(2)).is_err());
        let frame=plan(p("buds7i"),&before,true,"anc_level",2,1,Some(1)).unwrap().unwrap();
        assert_eq!(protocol::parse(&frame).unwrap(),([0x2b,4],[(1,vec![1,2])].into()));
        let off=state("anc",[(1,vec![0,0])].into());
        let frame=plan(p("buds6i"),&off,true,"anc_mode",2,0,None).unwrap().unwrap();
        assert_eq!(protocol::parse(&frame).unwrap(),([0x2b,4],[(1,vec![2,2])].into()));
        assert!(!controls(p("budsse4"),&before,true)[1].options.contains(&3));
        for raw in [vec![],vec![1],vec![1,1,1]]{assert!(controls(p("buds7"),&state("anc",[(1,raw)].into()),true)[0].options.is_empty())}
    }
    #[test] fn gestures_respect_model_semantics_and_never_overwrite_unknown_sides(){
        let before=state("double",[(1,vec![1]),(2,vec![2]),(3,vec![0,1,2,7,5,255])].into());
        assert_eq!(controls(p("buds6i"),&before,true)[0].options,vec![1,2]);
        let frame=plan(p("freeclip2"),&before,true,"double_left",7,1,None).unwrap().unwrap();
        assert_eq!(protocol::parse(&frame).unwrap(),([1,0x1f],[(1,vec![7])].into()));
        assert_eq!(p("freeclip2").double_actions[&7],"空间音频");assert_eq!(p("freeclip2").triple_actions[&7],"上一首");
        assert!(plan(p("freeclip2"),&before,true,"double_left",5,1,None).is_err());
        let unknown=state("double",[(1,vec![5]),(2,vec![1])].into());
        assert!(plan(p("freeclip2"),&unknown,true,"double_left",1,5,None).is_err());
        let swipe=state("swipe",[(1,vec![0]),(2,vec![0])].into());
        let frame=plan(p("freearc"),&swipe,true,"swipe",1,0,None).unwrap().unwrap();
        assert_eq!(protocol::parse(&frame).unwrap(),([0x2b,0x1e],[(1,vec![1]),(2,vec![1])].into()));
        assert!(plan(p("eyewear2"),&swipe,true,"swipe",255,0,None).is_err());
        assert!(plan(p("freearc"),&swipe,true,"swipe",255,0,None).is_err());
        for fields in [[(1,vec![0])].into(),[(1,vec![0]),(2,vec![255])].into(),[(1,vec![0,0]),(2,vec![0])].into()]{assert!(controls(p("freeclip2"),&state("swipe",fields),true)[0].options.is_empty())}
    }
    #[test] fn partial_send_failure_never_reads_retries_or_rolls_back(){
        let writes=std::cell::Cell::new(0);let reads=std::cell::Cell::new(0);
        let result=confirm_once(||{writes.set(writes.get()+1);Err("partial delivery".into())},||{reads.set(reads.get()+1);Ok(1)},|v|*v==1);
        assert!(result.unwrap_err().contains("可能已生效"));assert_eq!(writes.get(),1);assert_eq!(reads.get(),0);
    }
    #[test] fn failed_or_mismatched_readback_is_unknown_without_replay(){
        for failure in [true,false]{
            let writes=std::cell::Cell::new(0);let reads=std::cell::Cell::new(0);
            let result=confirm_once(||{writes.set(writes.get()+1);Ok(())},||{reads.set(reads.get()+1);if failure{Err("identity unavailable".into())}else{Ok(0)}},|v|*v==1);
            assert!(result.is_err());assert_eq!(writes.get(),1);assert_eq!(reads.get(),1);
        }
        assert_eq!(confirm_once(||Ok(()),||Ok(1),|v|*v==1).unwrap(),1);
    }
    #[test] fn readback_identity_comparison_rejects_product_model_firmware_or_color_changes(){
        let make=|model:&str,firmware:&str,id:&str,color:&str|Reading{model:model.into(),firmware:firmware.into(),appearance:Some(crate::appearance::Identity{model_id:id.into(),color_id:color.into()}),battery:[None;4],charging:None,eq:None,presets:vec![],sampled:0};
        let before=make("BTFT0027","6.0","000167","02");
        assert!(same_identity(&before,&make("BTFT0027","6.0","000167","02")));
        for changed in [make("BTFTOTHER","6.0","000167","02"),make("BTFT0027","6.1","000167","02"),make("BTFT0027","6.0","000173","02"),make("BTFT0027","6.0","000167","03")]{assert!(!same_identity(&before,&changed))}
    }
}
