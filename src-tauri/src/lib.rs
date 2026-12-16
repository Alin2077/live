/// Tauri 2 桌面端入口。
///
/// 业务逻辑全部留在前端，这里只提供浏览器做不到的事：
/// 系统文件对话框、由用户显式选中的路径读写、系统通知、应用内更新。
/// 前端通过 `src/core/platform.ts` 做条件调用，浏览器版行为完全不变。

#[tauri::command]
fn save_text_file(path: String, content: String) -> Result<(), String> {
  std::fs::write(&path, content).map_err(|e| format!("写入文件失败：{e}"))
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
  std::fs::read_to_string(&path).map_err(|e| format!("读取文件失败：{e}"))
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
    .invoke_handler(tauri::generate_handler![save_text_file, read_text_file])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
