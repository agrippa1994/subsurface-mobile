# Claude Guidelines — Subsurface Mobile

Invariants for every task in this project. Derived from
`docs/tasks/00-overview-and-conventions.md` (read that file first). These rules
OVERRIDE default behavior and apply to all tasks 01–13.

## What we are building

A brand-new Subsurface mobile app using **Expo + @expo/ui**, following OS
conventions (liquid glass on iOS 26). The existing Subsurface **desktop app is
untouched** — our core is a TypeScript port of its C++ core. iOS ships first; Android is a
later phase (task 13).

v1 scope:
- Import dives from **Suunto** (DM/SDE XML).
- Download dives from a dive computer over **BLE**, through libdivecomputer (task 14).
  Firmware update and Android USB serial are not in yet.
- Import/export the Subsurface **SSRF XML** logbook (`.ssrf` / `.xml`).
- Render the per-dive **profile diagram** and **core statistics**.
- Manage **buddies** and **dive sites**.

## Architecture (fixed decisions)

- **The core owns the state.** `modules/ssrf-core/src/core` holds the parsed
  in-memory logbook (exactly how the C++ core works) and serializes to XML. The app
  is a view/controller layer over `call(method, json)`, see `modules/ssrf-core/API.md`.
- **Native only where it has to be.** libdivecomputer and Bluetooth
  (`modules/ssrf-core/dc`), git (`modules/git-sync`), and the system's own
  frameworks. No Subsurface C++ is compiled.
- **SSRF file is the source of truth.** No SQLite, no separate DB. Every mutation
  re-serializes the log to disk (atomic write).
- **Port, don't invent.** The core follows upstream file by file and function by
  function, so that an upstream fix can be carried over. A result that differs from the
  desktop's is a bug, unless `modules/ssrf-core/PORT.md` lists it.

## Hard invariants

- **Never edit anything under `subsurface/`.** It is a git submodule, pinned to a
  fixed upstream commit, consumed read-only: the reference for the port, the test
  data, the stylesheets, and the source of libdivecomputer.
- Maintain `modules/ssrf-core/PORT.md`: the pinned upstream commit, and every deliberate
  difference from it, so drift is auditable.
- **Expo dev-client**, SDK **54+**. Not Expo Go — a custom native C++ module
  requires `expo prebuild` + a dev client.
- **TypeScript strict**. ESLint + Prettier. **Expo Router** for navigation.
- Every new source file begins with `// AI-generated (Claude)` (repo policy).
- **No emojis** in code, comments, or commit messages.
- Keep commits small and focused; explain what and why.
- License is **GPL-2.0** (a port of the GPL-2.0 core is a derivative work).

## Definition of done (whole project)

All task acceptance criteria pass plus global verification:
1. **Round-trip parity** with the C++ core across every file in `subsurface/dives/`.
2. **vitest** green (models + module-driven golden tests; expectations adapted
   from `subsurface/tests/testparse.cpp`).
3. **Interop**: export an SSRF file from the app and open it unchanged in desktop
   Subsurface.
4. **On-device**: a dev-client build renders profile + statistics for a
   Suunto-imported log.

## Task workflow

Tasks in `docs/tasks/NN-*.md` are executed **in order**; each ends with
**Acceptance criteria** that must pass before moving on. Track status in
`docs/tasks/PROGRESS.md`.
