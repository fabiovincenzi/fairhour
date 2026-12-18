mod activity;
mod idle;
mod tray;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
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
            idle::idle_seconds,
            tray::tray_sync,
            tray::tray_set_title,
            tray::tray_reset,
            tray::tray_next_action
        ])
        .build(tauri::generate_context!())
        .expect("error while building Fairhour Desktop");

    app.run(|app_handle, event| {
        // On macOS the dock icon reopens the hidden window. The tray menu's "Show Fairhour" item
        // covers Windows and Linux, where there is no reopen event.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = event {
            tray::show_main_window(app_handle);
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (app_handle, event);
    });
}
