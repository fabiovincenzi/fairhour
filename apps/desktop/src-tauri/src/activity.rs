//! Opt-in activity suggestions: report the frontmost application, never a window title.
//!
//! The Rust side only reads the name (and, where the platform exposes it, the bundle or process
//! identifier) of the app in front of the user. Window titles, file names and keystrokes are never
//! read, logged or sent anywhere: the WebView keeps the samples in local storage.

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontmostApp {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub identifier: Option<String>,
}

impl FrontmostApp {
    fn new(name: &str, identifier: Option<&str>) -> Option<Self> {
        let name = name.trim();
        if name.is_empty() {
            return None;
        }
        let identifier = identifier.map(str::trim).filter(|value| !value.is_empty());
        Some(Self {
            name: name.to_string(),
            identifier: identifier.map(str::to_string),
        })
    }
}

/// Returns the frontmost work app, or `None` when the platform has no supported detector.
#[tauri::command]
pub fn activity_frontmost_app() -> Option<FrontmostApp> {
    frontmost_app()
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
fn command_output(program: &str, args: &[&str]) -> Option<String> {
    let mut command = Command::new(program);
    command.args(args);
    #[cfg(target_os = "windows")]
    command.creation_flags(CREATE_NO_WINDOW);
    let output = command.output().ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8(output.stdout).ok()?;
    let trimmed = text.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

/// `lsappinfo` is read-only and needs no Accessibility permission, unlike scripting System Events.
#[cfg(target_os = "macos")]
fn macos_value(output: &str) -> Option<String> {
    let value = output
        .split_once('=')
        .map_or(output, |(_, value)| value)
        .trim()
        .trim_matches('"');
    if value.is_empty() {
        None
    } else {
        Some(value.to_string())
    }
}

#[cfg(target_os = "macos")]
fn frontmost_app() -> Option<FrontmostApp> {
    let asn = command_output("lsappinfo", &["front"])?;
    let name_output = command_output("lsappinfo", &["info", "-only", "name", asn.as_str()])?;
    let name = macos_value(&name_output)?;
    let identifier = command_output("lsappinfo", &["info", "-only", "bundleid", asn.as_str()])
        .and_then(|output| macos_value(&output));
    FrontmostApp::new(&name, identifier.as_deref())
}

#[cfg(target_os = "windows")]
fn frontmost_app() -> Option<FrontmostApp> {
    let script = r#"Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class FairhourForeground {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
'@
$handle = [FairhourForeground]::GetForegroundWindow()
$processId = 0
[void][FairhourForeground]::GetWindowThreadProcessId($handle, [ref]$processId)
(Get-Process -Id $processId).ProcessName"#;
    let output = command_output(
        "powershell",
        &["-NoProfile", "-NonInteractive", "-Command", script],
    )?;
    let name = output.lines().next()?.trim();
    FrontmostApp::new(name, None)
}

/// Tries `xdotool` first, then the EWMH `_NET_ACTIVE_WINDOW` property through `xprop`.
#[cfg(target_os = "linux")]
fn frontmost_app() -> Option<FrontmostApp> {
    if let Some(class) = command_output("xdotool", &["getactivewindow", "getwindowclassname"]) {
        let name = class.lines().next()?.trim();
        return FrontmostApp::new(name, Some(name));
    }

    let window = command_output("xprop", &["-root", "_NET_ACTIVE_WINDOW"])?;
    let id = window.rsplit_once(' ').map(|(_, value)| value.trim())?;
    if id.is_empty() || id == "0x0" {
        return None;
    }
    let class = command_output("xprop", &["-id", id, "WM_CLASS"])?;
    let values: Vec<&str> = class
        .split_once('=')?
        .1
        .split(',')
        .map(|value| value.trim().trim_matches('"'))
        .filter(|value| !value.is_empty())
        .collect();
    let name = *values.last()?;
    let identifier = values.first().copied();
    FrontmostApp::new(name, identifier)
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn frontmost_app() -> Option<FrontmostApp> {
    None
}

#[cfg(test)]
mod tests {
    use super::FrontmostApp;

    #[test]
    fn rejects_blank_names() {
        assert_eq!(FrontmostApp::new("   ", None), None);
    }

    #[test]
    fn trims_the_name_and_drops_an_empty_identifier() {
        let app = FrontmostApp::new("  Code  ", Some("   ")).expect("app");
        assert_eq!(app.name, "Code");
        assert_eq!(app.identifier, None);
    }

    #[test]
    fn keeps_the_identifier() {
        let app = FrontmostApp::new("Figma", Some("com.figma.Desktop")).expect("app");
        assert_eq!(app.identifier.as_deref(), Some("com.figma.Desktop"));
    }
}
