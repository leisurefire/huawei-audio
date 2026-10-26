//! FreeClip 2 standard edition only. Protocol facts: HuaweiPods 115f0801,
//! HuaweiFreeClip2Controller.kt. No accounts, firmware or file-transfer commands.
use crate::{bluetooth::Session,protocol::{self,Fields}};
pub const SOURCES:[&str;3]=["spatial","head_motion","noisy_volume"];
pub fn source(key:&str)->Option<&'static str>{match key {
    "spatial_mode"|"spatial_scene"=>Some("spatial"),
    "head_motion_enabled"|"head_motion_nod"|"head_motion_shake"=>Some("head_motion"),
    "noisy_volume"=>Some("noisy_volume"),_=>None,
}}
fn byte(f:&Fields,tag:u8)->Option<u8>{f.get(&tag).filter(|v|v.len()==1).map(|v|v[0])}
pub fn query(source:&str)->Result<([u8;2],Vec<(u8,Vec<u8>)>),String>{Ok(match source{
    "spatial"=>([0x2b,0xb4],vec![(1,vec![0x18]),(2,vec![]),(3,vec![])]),
    "head_motion"=>([0x2b,0xb4],vec![(1,vec![0x0b])]),
    "noisy_volume"=>([0x2b,0x88],vec![(1,vec![])]),_=>return Err("未知 FreeClip 2 测试功能".into()),
})}
pub fn accepts(source:&str,f:&Fields)->bool {match source {
    "spatial"=>byte(f,1)==Some(0x18)&&[2,3].iter().all(|t|byte(f,*t).is_some()),
    "head_motion"=>byte(f,1)==Some(0x0b)&&[2,3,4].iter().all(|t|byte(f,*t).is_some()),
    "noisy_volume"=>byte(f,1).is_some(),_=>false,
}}
pub fn read(s:&Session,source:&str)->Result<Fields,String>{
    crate::device_io::checkpoint()?;
    let(cmd,fields)=query(source)?;
    s.send(&protocol::frame(cmd,&fields))?;
    s.response_where(cmd,|f|accepts(source,f))
}
// Unknown or partial composite states never enable any associated write.
pub fn values(source:&str,f:&Fields)->Vec<(&'static str,Option<u8>,Vec<u8>)>{
    let valid=accepts(source,f)&&match source {
        "spatial"=>byte(f,2).is_some_and(|v|v<=2)&&byte(f,3).is_some_and(|v|v<=3),
        "head_motion"=>byte(f,2).is_some_and(|v|v<=1)&&[3,4].iter().all(|t|byte(f,*t).is_some_and(|v|v<=2)),
        "noisy_volume"=>byte(f,1).is_some_and(|v|v<=1),_=>false,
    };
    let spec:Vec<(&str,u8,u8)>=match source{
        "spatial"=>vec![("spatial_mode",2,2),("spatial_scene",3,3)],
        "head_motion"=>vec![("head_motion_enabled",2,1),("head_motion_nod",3,2),("head_motion_shake",4,2)],
        "noisy_volume"=>vec![("noisy_volume",1,1)],_=>vec![],
    };
    spec.into_iter().map(|(key,tag,max)|(key,byte(f,tag),if valid{(0..=max).collect()}else{vec![]})).collect()
}
pub fn write(key:&str,value:u8)->Result<Vec<u8>,String>{
    let(cmd,fields)=match key {
        "spatial_mode" if value<=2=>([0x2b,0xb4],vec![(1,vec![0x18]),(2,vec![value])]),
        "spatial_scene" if value<=3=>([0x2b,0xb4],vec![(1,vec![0x18]),(3,vec![value])]),
        "head_motion_enabled" if value<=1=>([0x2b,0xb4],vec![(1,vec![0x0b]),(2,vec![value])]),
        "head_motion_nod"|"head_motion_shake" if value<=2=>([0x2b,0xb4],vec![(1,vec![0x0b]),(if key=="head_motion_nod"{3}else{4},vec![value])]),
        "noisy_volume" if value<=1=>([0x2b,0x87],vec![(1,vec![value])]),
        _=>return Err("未知 FreeClip 2 设置或取值；未写入".into()),
    };Ok(protocol::frame(cmd,&fields))
}
#[cfg(test)]mod tests{
    use super::*;
    fn hex(s:&str)->Vec<u8>{s.as_bytes().chunks(2).map(|p|u8::from_str_radix(std::str::from_utf8(p).unwrap(),16).unwrap()).collect()}
    #[test]fn packets_match_independent_upstream_capture_fixtures(){
        for(source,expected)in[("spatial","5A000A002BB4010118020003009B3F"),("head_motion","5A0006002BB401010B289B"),("noisy_volume","5A0005002B8801009182")]{let(c,f)=query(source).unwrap();assert_eq!(protocol::frame(c,&f),hex(expected));}
        for(key,value,expected)in[("spatial_mode",1,"5A0009002BB401011802010170CC"),("spatial_mode",2,"5A0009002BB401011802010240AF"),("spatial_scene",3,"5A0009002BB401011803010367BE"),("head_motion_enabled",1,"5A0009002BB401010B020101F0B7"),("noisy_volume",0,"5A0006002B870101002EC5")]{assert_eq!(write(key,value).unwrap(),hex(expected));}
        assert_eq!(protocol::parse(&write("head_motion_nod",1).unwrap()).unwrap().1,[(1,vec![11]),(3,vec![1])].into());
        assert_eq!(protocol::parse(&write("head_motion_shake",2).unwrap()).unwrap().1,[(1,vec![11]),(4,vec![2])].into());
    }
    #[test]fn ack_wrong_subtype_partial_and_unknown_states_do_not_enable_controls(){
        for f in [Fields::new(),[(0x7f,vec![0])].into(),[(1,vec![11]),(2,vec![1]),(3,vec![0])].into(),[(1,vec![24]),(2,vec![3]),(3,vec![0])].into()] {assert!(values("spatial",&f).iter().all(|v|v.2.is_empty()));}
        assert!(!accepts("spatial",&[(1,vec![11]),(2,vec![1]),(3,vec![2]),(4,vec![0])].into()));
        assert!(values("head_motion",&[(1,vec![11]),(2,vec![1]),(3,vec![1])].into()).iter().all(|v|v.2.is_empty()));
        assert!(values("noisy_volume",&[(1,vec![2])].into())[0].2.is_empty());
        assert!(write("spatial_mode",3).is_err());assert!(write("noisy_volume",2).is_err());
    }
}
