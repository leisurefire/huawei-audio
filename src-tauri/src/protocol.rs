use std::collections::BTreeMap;
pub type Fields = BTreeMap<u8, Vec<u8>>;
pub fn crc(bytes: &[u8]) -> u16 {
    let mut c = 0u16;
    for b in bytes {
        c ^= (*b as u16) << 8;
        for _ in 0..8 {
            c = if c & 0x8000 != 0 {
                (c << 1) ^ 0x1021
            } else {
                c << 1
            };
        }
    }
    c
}
pub fn frame(cmd: [u8; 2], fields: &[(u8, Vec<u8>)]) -> Vec<u8> {
    let mut body = cmd.to_vec();
    for (tag, v) in fields {
        body.extend([*tag, v.len() as u8]);
        body.extend(v);
    }
    let mut f = vec![0x5a];
    f.extend(((body.len() + 1) as u16).to_be_bytes());
    f.push(0);
    f.extend(body);
    f.extend(crc(&f).to_be_bytes());
    f
}
pub fn query(cmd: [u8; 2], tags: &[u8]) -> Vec<u8> {
    frame(cmd, &tags.iter().map(|t| (*t, vec![])).collect::<Vec<_>>())
}
// OpenFreebuds uses 5A + BE length + 00; newer HuaweiPods captures use
// 5A 00 + LE length. Below 256 bytes they are identical. Accept either
// documented header without guessing when both reserved positions are set.
pub fn payload_len(header: &[u8]) -> Result<usize, String> {
    if header.len()<4 || header[0]!=0x5a || (header[1]!=0 && header[3]!=0) {
        return Err("协议帧头错误".into());
    }
    let len=if header[1]==0 {u16::from_le_bytes([header[2],header[3]])} else {u16::from_be_bytes([header[1],header[2]])} as usize;
    if !(3..=4096).contains(&len){return Err("协议帧长度错误".into())}
    Ok(len)
}
pub fn parse(f: &[u8]) -> Result<([u8; 2], Fields), String> {
    if f.len() < 8 {
        return Err("协议帧头错误".into());
    }
    let len = payload_len(f)?;
    if f.len() != len + 5 {
        return Err("协议帧长度错误".into());
    }
    if crc(&f[..f.len() - 2]) != u16::from_be_bytes([f[f.len() - 2], f[f.len() - 1]]) {
        return Err("CRC 校验失败".into());
    }
    let mut out = Fields::new();
    let mut p = 6;
    while p < f.len() - 2 {
        if p + 2 > f.len() - 2 {
            return Err("TLV 头不完整".into());
        }
        let tag = f[p];
        let n = f[p + 1] as usize;
        p += 2;
        if p + n > f.len() - 2 || out.contains_key(&tag) {
            return Err("TLV 越界或重复".into());
        }
        out.insert(tag, f[p..p + n].to_vec());
        p += n;
    }
    Ok(([f[4], f[5]], out))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn queries_match_successful_python_baseline() {
        assert_eq!(query([1,7], &[3,7,10,15]), [0x5a,0,0x0b,0,1,7,3,0,7,0,10,0,15,0,0x48,0x99]);
        assert_eq!(query([1,8], &[1,2,3]), [0x5a,0,9,0,1,8,1,0,2,0,3,0,0xfb,0xb9]);
    }
    #[test]
    fn crc_vector() {
        assert_eq!(crc(b"123456789"), 0x31c3);
    }
    #[test]
    fn roundtrip() {
        let f = frame([1, 8], &[(2, vec![100, 50, 255])]);
        assert_eq!(parse(&f).unwrap().1[&2], vec![100, 50, 255]);
    }
    #[test]
    fn reject_corruption() {
        let mut f = query([1, 8], &[1, 2, 3]);
        f[6] ^= 1;
        assert!(parse(&f).is_err());
    }
    #[test]
    fn reject_truncation() {
        let f = query([1, 8], &[1, 2]);
        for n in 0..f.len() {
            assert!(parse(&f[..n]).is_err())
        }
    }
    #[test]
    fn reject_duplicate() {
        assert!(parse(&frame([1, 8], &[(1, vec![]), (1, vec![])])).is_err())
    }
    #[test]
    fn long_frames_accept_both_documented_headers_with_full_crc_validation() {
        let fields=[(1,vec![42;200]),(2,vec![8;100])];
        let legacy=frame([0x2b,0x4a],&fields);
        assert_eq!(payload_len(&legacy).unwrap(),307);
        assert_eq!(parse(&legacy).unwrap().1[&2],vec![8;100]);
        let mut modern=legacy.clone();modern[1]=0;modern[2]=0x33;modern[3]=1;
        let end=modern.len()-2;let sum=crc(&modern[..end]).to_be_bytes();modern[end..].copy_from_slice(&sum);
        assert_eq!(parse(&modern).unwrap().1[&1],vec![42;200]);
        modern[3]=2;assert!(parse(&modern).is_err());
        assert!(payload_len(&[0x5a,1,0x33,1]).is_err());
        assert!(payload_len(&[0x5a,0,0,32]).is_err());
    }
}
