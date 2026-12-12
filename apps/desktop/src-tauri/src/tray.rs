//! The tray/menubar timer.
//!
//! The Rust side owns the native tray icon, its menu and its title. The WebView owns the timer
//! logic and the server calls: it pushes a localized menu with `tray_sync`, ticks the title with
//! `tray_set_title`, and drains the items the user clicked with `tray_next_action` instead of
//! having the tray start requests on its own. That keeps the personal access token in the WebView
//! and makes the same code work on macOS, Windows and Linux.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, State};

const TRAY_ID: &str = "timer";
const STATUS_ID: &str = "tray:status";
const TOGGLE_ID: &str = "tray:toggle";
const PROJECTS_ID: &str = "tray:projects";
const NO_PROJECTS_ID: &str = "tray:none";
const SHOW_ID: &str = "tray:show";
const QUIT_ID: &str = "tray:quit";
const PROJECT_PREFIX: &str = "tray:project:";

/// One action the user picked in the native menu; the WebView applies it to the server.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum TrayAction {
    Toggle,
    Project {
        #[serde(rename = "projectId")]
        project_id: String,
    },
}

/// A project row rendered in the tray menu.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayProject {
    pub id: String,
    pub name: String,
    pub running: bool,
}

/// The localized menu the WebView asks the tray to show.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayMenu {
    pub status_label: String,
    pub primary_label: String,
    pub projects_label: String,
    pub no_projects_label: String,
    pub show_label: String,
    pub quit_label: String,
    pub projects: Vec<TrayProject>,
}

/// The pending menu actions, drained by the WebView on its next tick.
#[derive(Default)]
pub struct TrayState {
    actions: Mutex<VecDeque<TrayAction>>,
    synced: AtomicBool,
}

impl TrayState {
    fn push(&self, action: TrayAction) {
        if let Ok(mut actions) = self.actions.lock() {
            actions.push_back(action);
        }
    }

    fn mark_synced(&self, synced: bool) {
        self.synced.store(synced, Ordering::Relaxed);
    }

    fn clear_actions(&self) {
        if let Ok(mut actions) = self.actions.lock() {
            actions.clear();
        }
    }

    /// True once the WebView has pushed a real menu; the tray stays hidden until then.
    pub fn is_synced(&self) -> bool {
        self.synced.load(Ordering::Relaxed)
    }
}

/// Creates the (initially hidden) tray icon. The WebView shows it with the first `tray_sync`.
pub fn init(app: &AppHandle) -> tauri::Result<()> {
    let menu = Menu::new(app)?;

    let mut builder = TrayIconBuilder::<tauri::Wry>::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip("Fairhour")
        .on_menu_event(|app, event| handle_menu_event(app, event.id.as_ref()));
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        // Hiding may be unsupported on some panels; it must not stop the app from starting.
        let _ = tray.set_visible(false);
    }
    Ok(())
}

fn handle_menu_event(app: &AppHandle, id: &str) {
    if id == QUIT_ID {
        app.exit(0);
        return;
    }
    if id == SHOW_ID {
        show_main_window(app);
        return;
    }
    if let Some(action) = action_for_menu_id(id) {
        if let Some(state) = app.try_state::<TrayState>() {
            state.push(action);
        }
    }
}

/// Shows, restores and focuses the main window after the user closed it to the tray.
pub(crate) fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Maps a native menu id to the action the WebView should apply. The status, the "no projects"
/// placeholder, the show and the quit items have no action here.
fn action_for_menu_id(id: &str) -> Option<TrayAction> {
    if id == TOGGLE_ID {
        return Some(TrayAction::Toggle);
    }
    id.strip_prefix(PROJECT_PREFIX)
        .map(|project_id| TrayAction::Project {
            project_id: project_id.to_string(),
        })
}

fn build_menu(app: &AppHandle, menu: &TrayMenu) -> tauri::Result<Menu<tauri::Wry>> {
    let status = MenuItem::with_id(app, STATUS_ID, &menu.status_label, false, None::<&str>)?;
    let primary = MenuItem::with_id(app, TOGGLE_ID, &menu.primary_label, true, None::<&str>)?;

    let projects = Submenu::with_id(app, PROJECTS_ID, &menu.projects_label, true)?;
    if menu.projects.is_empty() {
        projects.append(&MenuItem::with_id(
            app,
            NO_PROJECTS_ID,
            &menu.no_projects_label,
            false,
            None::<&str>,
        )?)?;
    } else {
        for project in &menu.projects {
            let item = CheckMenuItem::with_id(
                app,
                format!("{PROJECT_PREFIX}{}", project.id),
                &project.name,
                true,
                project.running,
                None::<&str>,
            )?;
            projects.append(&item)?;
        }
    }

    let quit = MenuItem::with_id(app, QUIT_ID, &menu.quit_label, true, None::<&str>)?;
    let show = MenuItem::with_id(app, SHOW_ID, &menu.show_label, true, None::<&str>)?;
    let menu = Menu::new(app)?;
    menu.append(&status)?;
    menu.append(&primary)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&projects)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&show)?;
    menu.append(&quit)?;
    Ok(menu)
}

/// Rebuilds the tray menu from the WebView's localized labels and project list.
#[tauri::command]
pub fn tray_sync(
    app: AppHandle,
    state: State<'_, TrayState>,
    menu: TrayMenu,
) -> Result<(), String> {
    let tray = app
        .tray_by_id(TRAY_ID)
        .ok_or_else(|| "The Fairhour tray icon is not available".to_string())?;
    let built = build_menu(&app, &menu).map_err(|error| error.to_string())?;
    tray.set_menu(Some(built))
        .map_err(|error| error.to_string())?;
    tray.set_visible(true).map_err(|error| error.to_string())?;
    state.mark_synced(true);
    Ok(())
}

/// Sets the menubar title (macOS, and Linux panels that support it) and the tooltip (Windows).
#[tauri::command]
pub fn tray_set_title(app: AppHandle, title: String, tooltip: String) -> Result<(), String> {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let title = if title.is_empty() { None } else { Some(title) };
        tray.set_title(title.as_deref())
            .map_err(|error| error.to_string())?;
        tray.set_tooltip(Some(tooltip))
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// Hides the tray and clears the title, for example after a disconnect.
#[tauri::command]
pub fn tray_reset(app: AppHandle, state: State<'_, TrayState>) -> Result<(), String> {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        tray.set_visible(false).map_err(|error| error.to_string())?;
        tray.set_title(None::<&str>)
            .map_err(|error| error.to_string())?;
    }
    state.clear_actions();
    state.mark_synced(false);
    Ok(())
}

/// Returns the next action the user picked, or `None` when the queue is empty.
#[tauri::command]
pub fn tray_next_action(state: State<'_, TrayState>) -> Option<TrayAction> {
    state.actions.lock().ok()?.pop_front()
}

#[cfg(test)]
mod tests {
    use super::{action_for_menu_id, TrayAction, PROJECT_PREFIX};

    #[test]
    fn maps_the_toggle_item() {
        assert_eq!(action_for_menu_id("tray:toggle"), Some(TrayAction::Toggle));
    }

    #[test]
    fn maps_a_project_item_to_its_id() {
        let id = format!("{PROJECT_PREFIX}4d1c2a3e-7b8f-4a6d-9c0e-5f6a7b8c9d0e");
        assert_eq!(
            action_for_menu_id(&id),
            Some(TrayAction::Project {
                project_id: "4d1c2a3e-7b8f-4a6d-9c0e-5f6a7b8c9d0e".to_string(),
            })
        );
    }

    #[test]
    fn ignores_status_placeholder_and_quit_items() {
        for id in [
            "tray:status",
            "tray:none",
            "tray:show",
            "tray:quit",
            "unknown",
        ] {
            assert_eq!(action_for_menu_id(id), None, "{id}");
        }
    }
}
