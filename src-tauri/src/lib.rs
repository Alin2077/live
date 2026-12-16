/// Tauri 2 桌面端入口。
///
/// 业务逻辑全部留在前端，这里只提供浏览器做不到的事：
/// 系统文件对话框、由用户显式选中的路径读写、系统通知、应用内更新，
/// 以及局域网同步用的本地 HTTP 服务（只做传输，数据合并在前端完成）。

mod sync_server;

use std::collections::HashMap;
use std::sync::mpsc;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

#[tauri::command]
fn save_text_file(path: String, content: String) -> Result<(), String> {
  std::fs::write(&path, content).map_err(|e| format!("写入文件失败：{e}"))
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
  std::fs::read_to_string(&path).map_err(|e| format!("读取文件失败：{e}"))
}

/* ---------------- 局域网同步 ---------------- */

/// 等待前端应答的请求表：请求 id -> 应答通道
fn pending() -> &'static Mutex<HashMap<String, mpsc::Sender<sync_server::SyncHttpResponse>>> {
  static PENDING: OnceLock<Mutex<HashMap<String, mpsc::Sender<sync_server::SyncHttpResponse>>>> =
    OnceLock::new();
  PENDING.get_or_init(|| Mutex::new(HashMap::new()))
}

#[derive(serde::Serialize)]
struct SyncServerInfo {
  running: bool,
  port: u16,
  ips: Vec<String>,
}

/// 启动局域网同步服务。请求会通过 `sync-request` 事件转给前端，
/// 前端处理完调用 `sync_server_respond` 回填应答。
#[tauri::command]
fn sync_server_start(app: AppHandle, port: u16) -> Result<SyncServerInfo, String> {
  let handle = app.clone();
  let handler: sync_server::Handler = Arc::new(move |req| {
    let id = req.id.clone();
    let (tx, rx) = mpsc::channel();
    if let Ok(mut map) = pending().lock() {
      map.insert(id.clone(), tx);
    }

    if handle.emit("sync-request", &req).is_err() {
      if let Ok(mut map) = pending().lock() {
        map.remove(&id);
      }
      return sync_server::SyncHttpResponse {
        status: 500,
        body: r#"{"ok":false,"error":"桌面端未响应"}"#.into(),
      };
    }

    match rx.recv_timeout(Duration::from_secs(30)) {
      Ok(response) => response,
      Err(_) => {
        if let Ok(mut map) = pending().lock() {
          map.remove(&id);
        }
        sync_server::SyncHttpResponse {
          status: 504,
          body: r#"{"ok":false,"error":"桌面端处理超时"}"#.into(),
        }
      }
    }
  });

  let port = sync_server::start(port, handler)?;
  Ok(SyncServerInfo {
    running: true,
    port,
    ips: sync_server::local_ips(),
  })
}

#[tauri::command]
fn sync_server_stop() {
  sync_server::stop();
}

#[tauri::command]
fn sync_server_status() -> SyncServerInfo {
  let port = sync_server::running_port().unwrap_or(0);
  SyncServerInfo {
    running: port != 0,
    port,
    ips: sync_server::local_ips(),
  }
}

/// 前端处理完一个同步请求后回填应答
#[tauri::command]
fn sync_server_respond(id: String, status: u16, body: String) -> Result<(), String> {
  let sender = pending().lock().ok().and_then(|mut map| map.remove(&id));
  match sender {
    Some(tx) => {
      let _ = tx.send(sync_server::SyncHttpResponse { status, body });
      Ok(())
    }
    None => Err("请求已过期或不存在".into()),
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_notification::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      save_text_file,
      read_text_file,
      sync_server_start,
      sync_server_stop,
      sync_server_status,
      sync_server_respond,
    ])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
