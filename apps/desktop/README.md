# @fairhour/desktop

The Fairhour desktop companion: a [Tauri 2](https://v2.tauri.app/) window with React and Vite. It
consumes `@fairhour/core` and `@fairhour/ui` from source, so the time math and the design system
are the same ones the web app uses.

## Connect to a server

On first launch the app asks for the URL of any Fairhour server (self-hosted or hosted) and a
personal access token created in that server's settings. The token is kept on the device and sent
to that server as `Authorization: Bearer <token>`; the client refuses paths that would leave the
configured server.

The token is currently stored in the WebView's local storage. OS keychain/secret-service storage
is a follow-up item, together with the rest of the desktop hardening.

## Tray timer

The desktop app keeps the timer one click away in the system tray (the menubar on macOS). The tray
menu starts and stops the running timer and switches to another project; the elapsed time ticks in
the menubar title on macOS and in the panel title on Linux, while Windows shows it in the tooltip.
The WebView owns the timer and calls the same `/api/v1` endpoints as the web app with the personal
access token, so the Rust side never sees it. Closing the window hides the app instead of quitting,
which keeps the timer running; use **Quit Fairhour** in the tray to exit.

## Activity suggestions

Activity suggestions are **off by default**. When enabled, the Rust backend reports only the name
of the frontmost app (an IDE, design tool or video editor) about once a minute; window titles,
file names and keystrokes are never read. The WebView keeps the samples in local storage on the
device, turns them into time entries you confirm or dismiss, and offers a one-click wipe. Nothing
is uploaded: only an entry you confirm is meant for your Fairhour server.

## Idle detection

While a timer runs, the Rust backend reports how long it has been since the last keyboard or mouse
input. When you come back after the configurable threshold (twelve minutes by default), the app asks
whether to keep or discard the idle time. Keeping it leaves the running entry untouched; discarding
trims the entry at the start of the idle period, so the away time is not billed. The threshold is
stored on the device. On platforms where the idle counter is unavailable, no prompt is raised.

## Commands

```bash
pnpm --filter @fairhour/desktop dev        # Vite dev server on http://localhost:1420
pnpm --filter @fairhour/desktop build      # TypeScript + Vite production build (no Rust)
pnpm --filter @fairhour/desktop test       # Vitest + Testing Library + axe
pnpm --filter @fairhour/desktop typecheck  # tsc --noEmit
pnpm --filter @fairhour/desktop check:rust # cargo check for src-tauri
pnpm --filter @fairhour/desktop tauri dev  # Tauri window (needs a Rust toolchain)
pnpm --filter @fairhour/desktop tauri build
```

The TypeScript side builds and tests without a Rust toolchain, so CI runs it on every change. The
`tauri` script runs `cargo check` before the Tauri CLI: the desktop release workflow
(`.github/workflows/desktop-release.yml`) calls `pnpm tauri build`, so it checks the Rust side
before it builds the bundles.

Linux needs the Tauri build dependencies (WebKitGTK, GTK, librsvg, patchelf); the release workflow
installs them. On macOS and Windows the platform WebView comes with the system.
