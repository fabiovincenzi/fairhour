mod activity;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![activity::activity_frontmost_app])
        .run(tauri::generate_context!())
        .expect("error while running Fairhour Desktop");
}
