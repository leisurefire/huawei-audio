//! Declarative upstream routing facts, shared with the UI. Names select a read
//! profile only; they never authorize a setting write.
use serde::Deserialize;
use std::collections::BTreeMap;
use std::sync::OnceLock;

#[derive(Debug, Deserialize)]
pub struct Profile {
    pub kind: String,
    pub names: Vec<String>,
    pub port: u32,
    pub form: String,
    pub model: Option<String>,
    pub settle_ms: u64,
    pub features: Vec<String>,
    pub resource_ids: Vec<String>,
    #[serde(default)] pub anc_modes: BTreeMap<u8,String>,
    #[serde(default)] pub anc_levels: BTreeMap<u8,String>,
    #[serde(default)] pub awareness_levels: BTreeMap<u8,String>,
    pub anc_default: Option<u8>,
    pub awareness_default: Option<u8>,
    #[serde(default)] pub eq_presets: BTreeMap<u8,String>,
    #[serde(default)] pub double_actions: BTreeMap<u8,String>,
    #[serde(default)] pub triple_actions: BTreeMap<u8,String>,
    #[serde(default)] pub swipe_actions: BTreeMap<u8,String>,
}
impl Profile {
    pub fn has(&self, feature: &str) -> bool { self.features.iter().any(|s| s == feature) }
    pub fn choice(&self) -> bool { matches!(self.kind.as_str(), "choicex5" | "choicex5pro") }
    pub fn extended(&self) -> bool { !["freeclip", "studio"].contains(&self.kind.as_str()) }
    pub fn tws(&self) -> bool { !["headband", "neckband"].contains(&self.form.as_str()) }
}
pub fn profiles() -> &'static [Profile] {
    static DATA: OnceLock<Vec<Profile>> = OnceLock::new();
    DATA.get_or_init(|| serde_json::from_str(include_str!("../../src/device-profiles.json")).expect("invalid bundled device catalog"))
}
pub fn by_kind(kind: &str) -> Option<&'static Profile> { profiles().iter().find(|p| p.kind == kind) }
pub fn by_name(name: &str) -> Option<&'static Profile> { profiles().iter().find(|p| p.names.iter().any(|n| n.eq_ignore_ascii_case(name.trim()))) }

#[cfg(test)] mod tests {
    use super::*;
    #[test] fn all_upstream_names_route_without_series_guessing() {
        let mut kinds=std::collections::HashSet::new();let mut names=std::collections::HashSet::new();
        for p in profiles() {
            assert!(kinds.insert(&p.kind));assert!([0,1,16].contains(&p.port));
            for name in &p.names { assert!(names.insert(name)); assert_eq!(by_name(name).unwrap().kind,p.kind); }
        }
        assert_eq!(names.len(),33);assert_eq!(profiles().len(),29);
        for name in ["HUAWEI FreeClip 3","HUAWEI FreeBuds Pro 50","My FreeBuds","Debug: Virtual device"] { assert!(by_name(name).is_none()); }
        assert_eq!(by_name(" HONOR Earbuds 2 Lite ").unwrap().port,16);
        assert_eq!(by_name("FreeBuds 3").unwrap().port,1);
        assert_eq!(by_name("HUAWEI FreeLace Pro").unwrap().settle_ms,2000);
        assert!(!by_kind("freeclip2").unwrap().has("anc"));
        assert!(!by_kind("budsse").unwrap().has("eq"));
        assert!(!by_kind("lacepro2").unwrap().tws());
    }
    #[test] fn captured_model_mappings_keep_distinct_wire_semantics(){
        let pro3=by_kind("budspro3").unwrap();let pro5=by_kind("budspro5").unwrap();
        assert_eq!(pro3.anc_levels[&1],"动态");assert_eq!(pro5.anc_levels[&3],"动态");
        assert_eq!(pro5.awareness_levels[&4],"智慧动态通透");
        assert_eq!(by_kind("buds6").unwrap().eq_presets[&0],"默认");
        assert!(!by_kind("buds6").unwrap().anc_modes.contains_key(&2));
        assert!(!by_kind("buds6").unwrap().anc_levels.contains_key(&2));
        assert!(!by_kind("budsse4").unwrap().anc_levels.contains_key(&3));
        assert_eq!(by_kind("buds7").unwrap().eq_presets[&5],"均衡");
        assert!(by_kind("freeclip2").unwrap().eq_presets.contains_key(&10));
        assert!(!by_kind("freeclip2").unwrap().eq_presets.contains_key(&2));
        assert!(by_kind("eyewear2").unwrap().swipe_actions.is_empty());
        for p in profiles(){
            assert!(p.eq_presets.keys().all(|v|*v<100));
            if !p.anc_levels.is_empty(){assert!(p.has("anc"));}
            if !p.double_actions.is_empty(){assert!(p.has("double"));}
            if !p.triple_actions.is_empty(){assert!(p.has("triple"));}
            if !p.swipe_actions.is_empty(){assert!(p.has("swipe"));}
        }
    }
}
