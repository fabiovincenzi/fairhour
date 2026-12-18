---
"@fairhour/desktop": minor
---

Add idle detection to the tray timer: when you return after a configurable idle threshold (twelve
minutes by default), Fairhour asks whether to keep or discard the idle time. Discarding trims the
running entry at the start of the idle period, keeping leaves it untouched, and the threshold is
stored on the device.
