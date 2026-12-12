mod activity;
mod tray;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            app.manage(tray::TrayState::default());
            tray::init(app.handle())?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // This is a tray app: once the WebView has connected the tray, closing the window hides
            // it and leaves the timer running. Without a tray, close exits as usual.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let synced = window
                    .app_handle()
                    .try_state::<tray::TrayState>()
                    .is_some_and(|state| state.is_synced());
                if synced {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            activity::activity_frontmost_app,
            tray::tray_sync,
            tray::tray_set_title,
            tray::tray_reset,
            tray::tray_next_action
        ])
        .run(tauri::generate_context!())
        .expect("error while running Fairhour Desktop");
}
