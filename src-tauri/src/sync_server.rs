//! 局域网同步服务：一个零依赖的 HTTP/1.1 迷你服务。
//!
//! 只做传输，不碰业务数据：
//! - `GET /ping` 直接在 Rust 侧应答，供手机端探测设备
//! - 其余请求通过回调交给上层；桌面端把它接到 Tauri 事件，由前端完成配对、鉴权与数据合并
//!
//! 用标准库实现，避免为一个小服务引入 axum / hyper 及其依赖树。

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// 请求体上限，防止局域网里被超大请求撑爆内存
pub const MAX_BODY: usize = 64 * 1024 * 1024;

/// 转交给上层处理的请求
#[derive(Debug, Clone, serde::Serialize)]
pub struct SyncHttpRequest {
    pub id: String,
    pub method: String,
    pub path: String,
    /// Authorization 头原文（配对后带 Bearer token）
    pub auth: String,
    pub body: String,
}

/// 上层给出的应答
#[derive(Debug, Clone)]
pub struct SyncHttpResponse {
    pub status: u16,
    pub body: String,
}

/// 请求处理回调；会在每个连接的线程里被调用，可以阻塞等待前端结果
pub type Handler = Arc<dyn Fn(SyncHttpRequest) -> SyncHttpResponse + Send + Sync>;

struct Running {
    port: u16,
    stop: Arc<AtomicBool>,
}

static SERVER: Mutex<Option<Running>> = Mutex::new(None);
static COUNTER: AtomicU64 = AtomicU64::new(0);

/// 启动服务并返回实际监听的端口；传入 0 表示由系统分配空闲端口。
pub fn start(port: u16, handler: Handler) -> Result<u16, String> {
    let mut guard = SERVER.lock().map_err(|_| "同步服务状态异常".to_string())?;
    if guard.is_some() {
        return Err("同步服务已在运行".into());
    }

    let listener = TcpListener::bind(("0.0.0.0", port))
        .map_err(|e| format!("无法监听端口 {port}：{e}"))?;
    let actual = listener.local_addr().map_err(|e| e.to_string())?.port();
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;

    let stop = Arc::new(AtomicBool::new(false));
    let stop_flag = stop.clone();
    std::thread::spawn(move || {
        while !stop_flag.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((stream, _addr)) => {
                    let handler = handler.clone();
                    std::thread::spawn(move || {
                        let _ = serve(stream, handler);
                    });
                }
                // 非阻塞监听下没有连接时立刻返回，短暂休眠避免空转
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(50));
                }
                Err(_) => break,
            }
        }
    });

    *guard = Some(Running { port: actual, stop });
    Ok(actual)
}

/// 停止服务；已在处理中的连接会自行结束
pub fn stop() {
    if let Ok(mut guard) = SERVER.lock() {
        if let Some(running) = guard.take() {
            running.stop.store(true, Ordering::Relaxed);
        }
    }
}

/// 正在监听的端口；未运行时返回 None
pub fn running_port() -> Option<u16> {
    SERVER.lock().ok().and_then(|guard| guard.as_ref().map(|r| r.port))
}

/// 本机局域网 IPv4 地址。
/// 用 UDP「连接」常见网关地址来让系统选出对应网卡，不发送任何数据包。
pub fn local_ips() -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for target in [
        "8.8.8.8:80",
        "192.168.1.1:80",
        "192.168.0.1:80",
        "10.0.0.1:80",
        "172.16.0.1:80",
    ] {
        let Ok(sock) = UdpSocket::bind("0.0.0.0:0") else { continue };
        if sock.connect(target).is_err() {
            continue;
        }
        let Ok(addr) = sock.local_addr() else { continue };
        let ip = addr.ip().to_string();
        if ip.starts_with("127.") || ip.contains(':') || out.contains(&ip) {
            continue;
        }
        out.push(ip);
    }
    out
}

fn next_id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("{nanos}-{}", COUNTER.fetch_add(1, Ordering::Relaxed))
}

fn serve(stream: TcpStream, handler: Handler) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(30)))?;
    stream.set_write_timeout(Some(Duration::from_secs(30)))?;

    let mut reader = BufReader::new(stream.try_clone()?);

    let mut request_line = String::new();
    if reader.read_line(&mut request_line)? == 0 {
        return Ok(());
    }
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("").to_uppercase();
    let raw_path = parts.next().unwrap_or("/");
    let path = raw_path.split('?').next().unwrap_or("/").to_string();

    let mut content_length: usize = 0;
    let mut auth = String::new();
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line)? == 0 {
            break;
        }
        let trimmed = line.trim_end_matches(['\r', '\n']);
        if trimmed.is_empty() {
            break;
        }
        if let Some((name, value)) = trimmed.split_once(':') {
            let name = name.trim().to_ascii_lowercase();
            let value = value.trim();
            if name == "content-length" {
                content_length = value.parse().unwrap_or(0);
            } else if name == "authorization" {
                auth = value.to_string();
            }
        }
    }

    if content_length > MAX_BODY {
        return write_response(
            stream,
            413,
            r#"{"ok":false,"error":"请求体过大"}"#,
        );
    }

    let mut body = vec![0u8; content_length];
    if content_length > 0 {
        reader.read_exact(&mut body)?;
    }
    let body = String::from_utf8_lossy(&body).to_string();

    // 浏览器端当客户端时会先发预检请求
    if method == "OPTIONS" {
        return write_response(stream, 204, "");
    }
    if method == "GET" && path == "/ping" {
        return write_response(stream, 200, r#"{"app":"live-planner","protocol":1}"#);
    }

    let response = handler(SyncHttpRequest {
        id: next_id(),
        method,
        path,
        auth,
        body,
    });
    write_response(stream, response.status, &response.body)
}

fn write_response(mut stream: TcpStream, status: u16, body: &str) -> std::io::Result<()> {
    let reason = match status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        401 => "Unauthorized",
        404 => "Not Found",
        413 => "Payload Too Large",
        500 => "Internal Server Error",
        504 => "Gateway Timeout",
        _ => "OK",
    };
    let bytes = body.as_bytes();
    let head = format!(
        "HTTP/1.1 {status} {reason}\r\n\
         Content-Type: application/json; charset=utf-8\r\n\
         Content-Length: {}\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Headers: Authorization, Content-Type\r\n\
         Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\
         Connection: close\r\n\r\n",
        bytes.len()
    );
    stream.write_all(head.as_bytes())?;
    stream.write_all(bytes)?;
    stream.flush()?;
    let _ = stream.shutdown(Shutdown::Write);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 服务状态是全局单例，测试之间必须串行
    static SERIAL: Mutex<()> = Mutex::new(());

    fn serial() -> std::sync::MutexGuard<'static, ()> {
        SERIAL.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn raw_roundtrip(port: u16, request: &str) -> String {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).expect("connect");
        stream.write_all(request.as_bytes()).expect("write");
        let mut response = String::new();
        stream.read_to_string(&mut response).expect("read");
        response
    }

    #[test]
    fn ping_is_answered_without_handler() {
        let _guard = serial();
        let handler: Handler = Arc::new(|_| SyncHttpResponse {
            status: 500,
            body: "{\"ok\":false}".into(),
        });
        let port = start(0, handler).expect("start");
        let response = raw_roundtrip(port, "GET /ping HTTP/1.1\r\nHost: live\r\n\r\n");
        stop();

        assert!(response.starts_with("HTTP/1.1 200 OK"));
        assert!(response.contains("live-planner"));
    }

    #[test]
    fn request_is_forwarded_to_handler() {
        let _guard = serial();
        let handler: Handler = Arc::new(|req| SyncHttpResponse {
            status: 200,
            body: format!(
                "{{\"path\":\"{}\",\"auth\":\"{}\",\"body\":{}}}",
                req.path,
                req.auth,
                if req.body.is_empty() { "null".to_string() } else { req.body }
            ),
        });
        let port = start(0, handler).expect("start");
        let body = r#"{"hello":"world"}"#;
        let request = format!(
            "POST /sync?x=1 HTTP/1.1\r\nHost: live\r\nAuthorization: Bearer abc\r\nContent-Length: {}\r\n\r\n{}",
            body.len(),
            body
        );
        let response = raw_roundtrip(port, &request);
        stop();

        assert!(response.starts_with("HTTP/1.1 200 OK"));
        assert!(response.contains("\"path\":\"/sync\""));
        assert!(response.contains("Bearer abc"));
        assert!(response.contains("hello"));
        assert!(response.contains("Access-Control-Allow-Origin: *"));
    }

    #[test]
    fn oversized_body_is_rejected() {
        let _guard = serial();
        let handler: Handler = Arc::new(|_| SyncHttpResponse {
            status: 200,
            body: "{}".into(),
        });
        let port = start(0, handler).expect("start");
        let request = format!(
            "POST /sync HTTP/1.1\r\nHost: live\r\nContent-Length: {}\r\n\r\n",
            MAX_BODY + 1
        );
        let response = raw_roundtrip(port, &request);
        stop();

        assert!(response.starts_with("HTTP/1.1 413"));
    }

    #[test]
    fn double_start_is_rejected_and_stop_releases_port() {
        let _guard = serial();
        let handler: Handler = Arc::new(|_| SyncHttpResponse {
            status: 200,
            body: "{}".into(),
        });
        let port = start(0, handler.clone()).expect("start");
        assert!(start(0, handler.clone()).is_err());
        assert_eq!(running_port(), Some(port));
        stop();
        assert_eq!(running_port(), None);
        // 端口已释放，可以重新绑定
        let again = start(0, handler);
        assert!(again.is_ok());
        stop();
    }

    #[test]
    fn local_ips_excludes_loopback() {
        for ip in local_ips() {
            assert!(!ip.starts_with("127."));
            assert!(!ip.contains(':'));
        }
    }
}
