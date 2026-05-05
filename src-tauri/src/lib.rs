use std::sync::Mutex;
use tauri::Manager;

static MAX_CONCURRENT_BROWSERS: usize = 4;

struct ConcurrencyGuard {
    running: Mutex<usize>,
}

/// 获取 Worker 并发槽位（最多 4 个浏览器同时存活）
#[tauri::command]
fn acquire_slot(state: tauri::State<'_, ConcurrencyGuard>) -> Result<(), String> {
    loop {
        {
            let mut running = state.running.lock().map_err(|e| e.to_string())?;
            if *running < MAX_CONCURRENT_BROWSERS {
                *running += 1;
                return Ok(());
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(500));
    }
}

/// 释放 Worker 并发槽位
#[tauri::command]
fn release_slot(state: tauri::State<'_, ConcurrencyGuard>) -> Result<(), String> {
    let mut running = state.running.lock().map_err(|e| e.to_string())?;
    if *running > 0 {
        *running -= 1;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_log::Builder::new().build())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .manage(ConcurrencyGuard { running: Mutex::new(0) })
        .invoke_handler(tauri::generate_handler![acquire_slot, release_slot])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
