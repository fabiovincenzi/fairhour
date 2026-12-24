---
title: Desktop app
description: Install the Fairhour desktop companion, connect it to your server and use the tray timer, idle detection and private activity suggestions.
sidebar:
  order: 9
---

The desktop companion is a Tauri app that connects to any Fairhour server (self-hosted or hosted).
It reuses the same time math and design system as the web app.

## Connect to your server

Create a personal access token in [workspace settings](/fairhour/guides/workspace-settings/#api-tokens)
and copy it. On first launch the app asks for:

- the **server URL**, for example `https://time.example.com` or `http://localhost:3000`;
- the **personal access token**.

The token is kept on the device and sent as `Authorization: Bearer <token>` to that server. The
client refuses paths that would leave the configured server. For now the token is stored in the
app's local storage; keep your device secure.

## Tray timer

The timer is one click away in the system tray (the menu bar on macOS):

- start and stop the running timer from the tray menu;
- see the elapsed time in the menu bar title on macOS, in the panel title on Linux, or in the
  tooltip on Windows;
- closing the window hides the app instead of quitting, so the timer keeps running; use **Quit
  Fairhour** in the tray to exit;
- the WebView calls the same `/api/v1` endpoints as the web app, so the entry appears in your
  workspace like any other entry.

## Idle detection

While a timer runs, the app watches how long it has been since the last keyboard or mouse input.
When you come back after the threshold (twelve minutes by default, stored on the device), it asks
whether to keep or discard the idle time:

- **Keep** leaves the running entry untouched.
- **Discard** trims the entry at the start of the idle period, so the away time is not billed.

On platforms where the idle counter is unavailable, no prompt is raised.

## Private activity suggestions

Activity suggestions are **off by default**. When you turn them on:

- the desktop backend reports only the **name of the frontmost application** about once a minute
  (for example an IDE, design tool or video editor);
- window titles, file names and keystrokes are never read;
- samples stay in local storage on the device, where the app turns them into suggested time
  entries you confirm or dismiss;
- nothing is uploaded until you confirm an entry, and a one-click wipe clears the samples.

## Building from source

Requirements: Node.js 22.18 or newer, pnpm, and Rust stable with the
[Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform. Linux also
needs WebKitGTK, GTK, librsvg and patchelf; macOS and Windows use the system WebView.

```bash
pnpm --filter @fairhour/desktop dev        # Vite dev server on http://localhost:1420
pnpm --filter @fairhour/desktop test       # Vitest + Testing Library + axe
pnpm --filter @fairhour/desktop check:rust # cargo check for src-tauri
pnpm --filter @fairhour/desktop tauri dev  # Tauri window (needs a Rust toolchain)
pnpm --filter @fairhour/desktop tauri build
```

Release bundles are attached to GitHub releases when `@fairhour/desktop` is released; signing is
described in the [maintainer guide](/fairhour/maintainers/desktop-signing/).
