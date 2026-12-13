//! Idle detection: how long since the user last touched the keyboard or mouse.
//!
//! The Rust side only reads the system idle counter. The WebView owns the timer and the prompt: it
//! polls this command while a timer runs and, when the user comes back after the configured
//! threshold, offers to keep the idle time or trim the running entry at the start of the idle
//! period. No input content, window title or keystroke is ever read.

/// Returns the whole seconds since the last user input, or `None` when the platform cannot tell.
#[tauri::command]
pub fn idle_seconds() -> Option<u64> {
    idle_seconds_impl()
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

/// Parses the first whole number in a milliseconds report (`xprintidle`, `xssstate`, PowerShell).
#[cfg(any(target_os = "windows", target_os = "linux", test))]
fn idle_seconds_from_millis(output: &str) -> Option<u64> {
    let line = output.lines().find(|line| !line.trim().is_empty())?;
    let millis = line.trim().split_whitespace().next()?.parse::<u64>().ok()?;
    Some(millis / 1_000)
}

/// Parses `ioreg`'s `HIDIdleTime`, which macOS reports in nanoseconds.
#[cfg(any(target_os = "macos", test))]
fn parse_ioreg_idle(output: &str) -> Option<u64> {
    let line = output.lines().find(|line| line.contains("HIDIdleTime"))?;
    let (_, value) = line.split_once('=')?;
    let nanoseconds = value
        .trim()
        .split_whitespace()
        .next()?
        .parse::<u64>()
        .ok()?;
    Some(nanoseconds / 1_000_000_000)
}

#[cfg(target_os = "macos")]
fn idle_seconds_impl() -> Option<u64> {
    // `ioreg` is read-only and needs no Accessibility permission, unlike scripting System Events.
    let output = command_output("ioreg", &["-c", "IOHIDSystem"])?;
    parse_ioreg_idle(&output)
}

#[cfg(target_os = "windows")]
fn idle_seconds_impl() -> Option<u64> {
    let script = r#"Add-Type @'
using System;
using System.Runtime.InteropServices;
public struct LASTINPUTINFO {
  public uint cbSize;
  public uint dwTime;
}
public static class FairhourIdle {
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
  [DllImport("kernel32.dll")] public static extern uint GetTickCount();
}
'@
$info = New-Object LASTINPUTINFO
$info.cbSize = 8
[void][FairhourIdle]::GetLastInputInfo([ref]$info)
$ticks = [long][FairhourIdle]::GetTickCount()
($ticks - [long]$info.dwTime + 4294967296) % 4294967296"#;
    let output = command_output(
        "powershell",
        &["-NoProfile", "-NonInteractive", "-Command", script],
    )?;
    idle_seconds_from_millis(&output)
}

/// Tries `xprintidle` first, then `xssstate`; Wayland without either reports no idle time.
#[cfg(target_os = "linux")]
fn idle_seconds_impl() -> Option<u64> {
    if let Some(output) = command_output("xprintidle", &[]) {
        if let Some(seconds) = idle_seconds_from_millis(&output) {
            return Some(seconds);
        }
    }
    let output = command_output("xssstate", &["-i"])?;
    idle_seconds_from_millis(&output)
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn idle_seconds_impl() -> Option<u64> {
    None
}

#[cfg(test)]
mod tests {
    use super::{idle_seconds_from_millis, parse_ioreg_idle};

    #[test]
    fn converts_milliseconds_to_whole_seconds() {
        assert_eq!(idle_seconds_from_millis("65000\n"), Some(65));
        assert_eq!(idle_seconds_from_millis(" 1250 \r\n"), Some(1));
    }

    #[test]
    fn reads_the_first_number_and_ignores_extra_output() {
        assert_eq!(idle_seconds_from_millis("\n  9000 extra words\n"), Some(9));
    }

    #[test]
    fn rejects_empty_or_non_numeric_reports() {
        assert_eq!(idle_seconds_from_millis(""), None);
        assert_eq!(idle_seconds_from_millis("   \n"), None);
        assert_eq!(idle_seconds_from_millis("not a number"), None);
    }

    #[test]
    fn parses_ireg_hid_idle_time_in_nanoseconds() {
        let output = "  |   \"HIDIdleTime\" = 12000000000\n";
        assert_eq!(parse_ioreg_idle(output), Some(12));
    }

    #[test]
    fn rejects_ireg_output_without_the_idle_property_or_value() {
        assert_eq!(
            parse_ioreg_idle("  |   \"HIDPointerAcceleration\" = 1\n"),
            None
        );
        assert_eq!(parse_ioreg_idle("  |   \"HIDIdleTime\" = nope\n"), None);
    }
}
