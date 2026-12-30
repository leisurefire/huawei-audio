//! Small, bounded HTTPS requests for two public JSON resources.
use std::{
    ffi::c_void,
    ptr::{null, null_mut},
    time::{Duration, Instant},
};
use windows_sys::Win32::{Foundation::GetLastError, Networking::WinHttp::*};

pub enum Resource<'a> {
    Palette(&'a str),
    LatestRelease,
}

#[derive(Debug)]
pub enum FetchError {
    Connect,
    Setup,
    Send(u32),
    Receive(u32),
    Status(u32),
    Timeout,
    Read,
    Size,
}

struct Handle(*mut c_void);

impl Handle {
    fn new(value: *mut c_void) -> Result<Self, FetchError> {
        if value.is_null() {
            Err(FetchError::Connect)
        } else {
            Ok(Self(value))
        }
    }
}

impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            WinHttpCloseHandle(self.0);
        }
    }
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

pub fn get(resource: Resource<'_>) -> Result<Vec<u8>, FetchError> {
    let release = matches!(resource, Resource::LatestRelease);
    let (host, path) = match resource {
        Resource::Palette(id) => (
            "smarthome-drcn.dbankcdn.cn",
            format!("/device/guide/AAM001/{id}/{id}.json"),
        ),
        Resource::LatestRelease => (
            "api.github.com",
            "/repos/leisurefire/huawei-audio/releases/latest".to_owned(),
        ),
    };
    let start = Instant::now();
    unsafe {
        let session = Handle::new(WinHttpOpen(
            wide(concat!("EarPan/", env!("CARGO_PKG_VERSION"))).as_ptr(),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            null(),
            null(),
            0,
        ))?;
        if WinHttpSetTimeouts(session.0, 3000, 3000, 3000, 3000) == 0 {
            return Err(FetchError::Setup);
        }
        let connection = Handle::new(WinHttpConnect(session.0, wide(host).as_ptr(), 443, 0))?;
        let request = Handle::new(WinHttpOpenRequest(
            connection.0,
            wide("GET").as_ptr(),
            wide(&path).as_ptr(),
            null(),
            null(),
            null(),
            WINHTTP_FLAG_SECURE | if release { WINHTTP_FLAG_REFRESH } else { 0 },
        ))?;
        let policy = WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
        if WinHttpSetOption(
            request.0,
            WINHTTP_OPTION_REDIRECT_POLICY,
            (&raw const policy).cast(),
            4,
        ) == 0
        {
            return Err(FetchError::Setup);
        }
        if WinHttpSendRequest(request.0, null(), 0, null(), 0, 0, 0) == 0 {
            return Err(FetchError::Send(GetLastError()));
        }
        if WinHttpReceiveResponse(request.0, null_mut()) == 0 {
            return Err(FetchError::Receive(GetLastError()));
        }
        let mut status = 0u32;
        let mut size = 4;
        if WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            null(),
            (&raw mut status).cast(),
            &mut size,
            null_mut(),
        ) == 0
            || status != 200
        {
            return Err(FetchError::Status(status));
        }
        let mut bytes = Vec::new();
        let mut buffer = [0u8; 8192];
        loop {
            if start.elapsed() > Duration::from_secs(10) {
                return Err(FetchError::Timeout);
            }
            let mut read = 0;
            if WinHttpReadData(
                request.0,
                buffer.as_mut_ptr().cast(),
                buffer.len() as u32,
                &mut read,
            ) == 0
            {
                return Err(FetchError::Read);
            }
            if read == 0 {
                return Ok(bytes);
            }
            if bytes.len() + read as usize > 512 * 1024 {
                return Err(FetchError::Size);
            }
            bytes.extend_from_slice(&buffer[..read as usize]);
        }
    }
}
