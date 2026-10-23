//! Display-only product artwork. These resource IDs never authorize device writes.
use serde::Deserialize;
use std::{collections::BTreeMap,sync::OnceLock};

#[derive(Deserialize)]
#[serde(rename_all="camelCase")]
struct Color { image:String, image_color_id:Option<String> }
#[derive(Deserialize)]
#[serde(rename_all="camelCase")]
struct Product { kind:String,names:Vec<String>,model_id:Option<String>,colors:BTreeMap<String,Color>,fallback:Option<Color> }
fn catalog()->&'static [Product] {
 static CATALOG:OnceLock<Vec<Product>>=OnceLock::new();
 CATALOG.get_or_init(||serde_json::from_str(include_str!("../../src/product-artwork.json")).expect("validated product artwork catalog"))
}
fn code(value:&str,length:usize)->Option<String>{(value.len()==length&&value.bytes().all(|b|b.is_ascii_hexdigit())).then(||value.to_ascii_uppercase())}
fn local_png(path:&str)->bool {
 path.strip_prefix("/products/").and_then(|p|p.strip_suffix(".png")).is_some_and(|p|!p.is_empty()&&p.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'-'|b'_'|b'.'))&&!p.contains(".."))
}
/// Mirrors the frontend's exact alias, identity and numeric minimum-color policy.
/// Never derive a filename from an untrusted Bluetooth name or model ID.
pub fn product_path(kind:&str,name:&str,model_id:Option<&str>,color_id:Option<&str>)->Option<String>{
 let products:Vec<_>=catalog().iter().filter(|p|p.kind==kind).collect();
 let model=model_id.and_then(|v|code(v,6));let color=color_id.and_then(|v|code(v,2));
 let product=products.iter().find(|p|p.names.iter().any(|n|n.trim().eq_ignore_ascii_case(name.trim()))).copied().or_else(||{
  if products.len()==1||name.is_empty(){products.first().copied()}else{products.iter().find(|p|model.is_some()&&p.model_id==model).copied()}
 })?;
 let exact=if model.is_some()&&product.model_id==model {color.as_ref().and_then(|id|product.colors.get(id).filter(|c|c.image_color_id.as_ref().is_none_or(|v|v==id)))}else{None};
 let minimum=product.colors.iter().filter(|(id,c)|code(id,2).is_some()&&local_png(&c.image)).min_by_key(|(id,_)|u8::from_str_radix(id,16).unwrap()).map(|(_,c)|c);
 exact.filter(|c|local_png(&c.image)).or(minimum).or(product.fallback.as_ref().filter(|c|local_png(&c.image))).map(|c|c.image.clone())
}

#[cfg(test)]
mod tests {
 use super::*;
 #[test]fn minimum_color_is_used_when_identity_is_missing_or_invalid(){
  assert_eq!(product_path("freeclip","HUAWEI FreeClip",None,None).as_deref(),Some("/products/00014B-07.png"));
  assert_eq!(product_path("freeclip","HUAWEI FreeClip",Some("000151"),Some("13")).as_deref(),Some("/products/00014B-07.png"));
  assert_eq!(product_path("freeclip","HUAWEI FreeClip",Some("00014b"),Some("13")).as_deref(),Some("/products/00014B-13.png"));
  assert_eq!(product_path("studio","HUAWEI FreeBuds Studio",None,None).as_deref(),Some("/products/00003B-02.png"));
 }
 #[test]fn shared_protocol_names_keep_their_own_product_artwork(){
  let honor=product_path("buds4i","HONOR Earbuds 2 Lite",None,None).unwrap();
  assert!(honor.contains("honor-earbuds-2-lite"));
  assert_ne!(product_path("buds4i","HUAWEI FreeBuds 4i",None,None),Some(honor));
  assert_eq!(product_path("unknown","../../anything",None,None),None);
 }
 #[test]fn every_artwork_reference_is_a_bundled_png(){
  for p in catalog(){for c in p.colors.values().chain(p.fallback.iter()){
   assert!(local_png(&c.image),"{}",c.image);
   assert!(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../public").join(c.image.trim_start_matches('/')).is_file(),"{}",c.image);
  }}
 }
}
