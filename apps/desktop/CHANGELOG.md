# @fairhour/desktop

## 0.1.0

### Minor Changes

- [#219](https://github.com/fabiovincenzi/fairhour/pull/219) [`c7f2cb8`](https://github.com/fabiovincenzi/fairhour/commit/c7f2cb8742a9b7b31745b19d42f778ea9438f2ae) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add opt-in, private activity suggestions: detect the frontmost IDE, design or video app, turn
  local activity into time entries you confirm, and wipe the local activity log with one click. It is
  off by default, stores activity only on the device, and never records window titles or keystrokes.

- [#230](https://github.com/fabiovincenzi/fairhour/pull/230) [`6f5cbbb`](https://github.com/fabiovincenzi/fairhour/commit/6f5cbbb0adf7bc3ba7e76120c5c17ab598fc5ac5) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add idle detection to the tray timer: when you return after a configurable idle threshold (twelve
  minutes by default), Fairhour asks whether to keep or discard the idle time. Discarding trims the
  running entry at the start of the idle period, keeping leaves it untouched, and the threshold is
  stored on the device.

- [#184](https://github.com/fabiovincenzi/fairhour/pull/184) [`f6d27e5`](https://github.com/fabiovincenzi/fairhour/commit/f6d27e5cf6d928902968214880ae2a1ac03101ed) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the Tauri 2 desktop scaffold: a React and Vite window that reuses `@fairhour/core` and
  `@fairhour/ui`, connects to any Fairhour server with a personal access token, and keeps the token
  on the device.

- [#229](https://github.com/fabiovincenzi/fairhour/pull/229) [`2ea3230`](https://github.com/fabiovincenzi/fairhour/commit/2ea3230a1c47fa377979db7b55f76f8f798ab9ce) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the tray/menubar timer: start, stop and switch projects from the system tray, with the running
  time ticking in the menubar title on macOS, the panel title on Linux and the tooltip on Windows.
  The tray goes through the REST API with the personal access token and keeps the timer running when
  the window is closed.

### Patch Changes

- Updated dependencies [[`9ca2ccd`](https://github.com/fabiovincenzi/fairhour/commit/9ca2ccd94945cb4e0a1ac629082b3d0d23a34159), [`3c63aa6`](https://github.com/fabiovincenzi/fairhour/commit/3c63aa60369922c8c8df872e1dbb566e21041eae), [`7541040`](https://github.com/fabiovincenzi/fairhour/commit/754104007d4c4549f514d761ae08aae0dbcda4d4)]:
  - @fairhour/core@0.2.0
  - @fairhour/ui@0.1.0
