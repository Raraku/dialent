# Project instructions

## Simulator and development server cleanup

Simulator sessions previously kept running after testing and drained the user's
battery. Treat cleanup as part of completing every development or testing task.

- Reuse one simulator whenever possible. If a check requires another device or
  runtime, shut down the previous test simulator before starting the next one.
- Track the simulator device IDs and temporary processes started for the task,
  including Metro/Expo servers, preview servers, test watchers, and USB relays.
- Before finishing the task, shut down simulators started for testing with
  `xcrun simctl shutdown <device-id>` and stop temporary servers and their child
  processes. Clean up after failed or interrupted checks as well as successful
  ones; closing a terminal or Simulator window alone is not sufficient.
- Verify cleanup: confirm the task's simulators are no longer booted and its
  temporary server processes and listening ports are gone.
- Preserve unrelated processes and sessions the user already had running. Leave
  a test simulator or development server running only when the user explicitly
  asks for it, and state what remains active in the handoff.

## Current design

The complete design and prototype in `design/redesign/` supersede earlier screen
exports and navigation specifications. Use `docs/redesign.md` to track implementation
and verification. Preserve existing local libraries and saved endpoint credentials.
