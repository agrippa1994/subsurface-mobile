# Subsurface Mobile

**Your whole dive log, on your phone. In a file you own.**

A native iOS and Android companion to [Subsurface](https://subsurface-divelog.org/),
on a port of the desktop app's core. It reads and writes the same SSRF
logbook, computes the same profiles, and needs no account.

<p align="center">
  <img src="docs/screenshots/profile.png" width="240" alt="Dive profile in dark mode, scrubbed to 13:45, showing depth, temperature, tank pressure, deco ceiling and events">
  <img src="docs/screenshots/dives.png" width="240" alt="Dive list grouped by trip, with depth, duration and rating">
  <img src="docs/screenshots/sites-map.png" width="240" alt="Map of dive sites around Palau">
</p>

## Every dive, down to the second

Depth, water temperature, tank pressure, the decompression ceiling and the events
your computer recorded, on one chart. Drag to read off any moment, pinch to zoom,
or turn the phone sideways to give the profile the whole screen.

<p align="center">
  <img src="docs/screenshots/profile-landscape.png" width="720" alt="Dive profile filling the screen in landscape">
</p>

Below the chart are the numbers divers look for: SAC, OTU, CNS, average depth,
cylinders and gases. Gradient factors are yours to set, and the ceiling is drawn
to match.

## Bring the log you already have

- **Subsurface:** open or merge `.ssrf` and `.xml` logbooks, and export them for the
  desktop app. It is the same serializer on both sides.
- **Suunto:** import DM4 and DM5 databases, `.sde` archives, and the XML and JSON the
  Suunto app exports.
- **SSI:** choose dives to add from your SSI logbook, or push a dive to it.
- **Files, Mail, AirDrop:** open a logbook from anywhere, then choose to open it or
  merge it.
- **Your buddies' dives:** share a dive as a file. Subsurface on the other phone opens it
  in the editor, with the next number and without your equipment, before it is added.
- **Dive computers:** download over Bluetooth LE through libdivecomputer, with
  vendors including Aqualung, Cressi, Heinrichs Weikamp, Mares, Oceanic, Scubapro
  and Shearwater.

> **Status:** Bluetooth download has been tested against a simulated dive computer
> only, not yet against real hardware. See
> [the task notes](docs/tasks/14-dive-computer-download.md) for how to check it.

<p align="center">
  <img src="docs/screenshots/dive-computer-vendors.png" width="240" alt="Dive computer vendor picker">
  <img src="docs/screenshots/edit-dive.png" width="240" alt="Dive editor offering to copy site, buddies, suit and cylinders from the previous dive">
  <img src="docs/screenshots/dive-details.png" width="240" alt="Dive details: SAC, OTU, CNS, rating, site, trip, buddy and suit">
</p>

Logging a trip is quick too. **Same as previous dive** copies the site, buddies,
divemaster, suit and cylinders in one tap.

## See where you have been

Every site with coordinates sits on a map, and each one lists the dives you did
there. Add sites, edit them, or switch to a plain list.

<p align="center">
  <img src="docs/screenshots/site-detail.png" width="240" alt="Site page with map, coordinates and the dives done there">
</p>

## Know your diving

Total time, depth and air consumption across the whole log, or filtered to one
year or one site. Charts break down dives per year, by depth and by duration, along
with average SAC per year.

<p align="center">
  <img src="docs/screenshots/statistics.png" width="240" alt="Statistics: dives, total time, max depth, average SAC and sites, with year and site filters">
  <img src="docs/screenshots/statistics-charts.png" width="240" alt="Charts of dives by depth and duration, and average SAC per year">
  <img src="docs/screenshots/nitrox.png" width="240" alt="Nitrox calculator: MOD, pO2 and best mix">
</p>

A **nitrox calculator** rounds it out: MOD, pO2, best mix, and the no-deco limit
against air, for salt or fresh water.

## Your data stays yours

- **The logbook is a file.** No database and no lock-in. Every change is written to a
  standard SSRF file that desktop Subsurface reads.
- **No account, no analytics, no crash reporting.** Problems go to a log on the device
  that you can read, share or clear.
- **Back up with git.** Optional sync keeps the logbook in your own repository over SSH.
- **Ask an AI about your diving.** The [optional MCP server](docs/mcp.md) lets an
  assistant read your logbook and, with editing enabled, manage gear and edit dives.
  It has no password. Each server session starts with editing off.
- **Free software.** GPL-2.0, like the Subsurface core it is built on.

Dive data only leaves the device when you export it, or use SSI, MCP or git sync. The
maps load their tiles from Apple Maps on iOS and OpenFreeMap on Android.

## At home on your phone

Native controls throughout: liquid glass on iOS 26 and later, Material on Android,
dark mode, metric or imperial units, and VoiceOver labels on the profile and the
dive list. In English and German, following the device's language (or the
per-app language in the system settings).

<sub>Screenshots: version 1.5.0 on the iOS 27 simulator, showing the unmodified
upstream sample logbook, `subsurface/dives/SampleDivesV2.ssrf`.</sub>

## Use at your own risk

Subsurface Mobile is a logbook and a set of planning aids, not a dive computer
and not a medical device. The decompression figures (ceilings, calculated NDL
and TTS, tissue loading, surface GF), the planner, and the gas and nitrox
calculators come from published models applied to the data you logged or
entered. They can be wrong and have had limited testing. Do not plan or
conduct a dive on them alone: check every figure against another source and
your dive computer, and dive within your training. The app says the same
under the Tools list, on each calculator, under a dive's profile, and in
Settings > About.

## Availability

The app is not in any app store. Build it from source, as described under
[Getting started](#getting-started). [docs/release.md](docs/release.md) covers
distribution.

## Not in yet

- Dive computer firmware update
- Android USB serial and Bluetooth classic downloads

## Architecture

TS / React Native (Expo Router, @expo/ui, react-native-skia). The core, in
`modules/ssrf-core/src/core`, owns the in-memory logbook and serializes it to SSRF XML.
The SSRF file is the source of truth — no separate database.

The app runs on iOS and Android, not on the web. A file with two versions is `x.tsx`
for iOS and `x.android.tsx` for Android. A form is written once: its rows are
`src/components/native-rows`, which is SwiftUI on one platform and Compose on the other,
with the same props (`native-rows.types.ts`). Each layer of `src/` imports only from those
before it, which ESLint checks (`eslint.config.js`): `i18n` and `constants`, `models`,
`lib`, `queries`, `hooks`, `components` and `widgets`, `features`, `app`. Files in
`app/` are routes: each names the screen in `features/` that it shows. A change to the logbook
goes through `src/lib/logbook-write.ts`, whoever makes it. Screens and hooks do not call the
native modules (`modules/`): `lib` and `queries` do. The modules know nothing of `src/`. ESLint
checks both.

The core is a TypeScript port of Subsurface's C++ core, tested against what that one makes of
the same logbooks. Native code is left where a device or a library needs it: dive computers
(libdivecomputer over Bluetooth, `modules/ssrf-core/dc`), git (`modules/git-sync`), Apple Health.
The `subsurface/` git submodule, pinned to a fixed commit and read-only, is the reference for
the port, the test data, and the source of libdivecomputer. See
[modules/ssrf-core/PORT.md](modules/ssrf-core/PORT.md) for the pin, and for where the port differs.

## Requirements

- Xcode + iOS 26 SDK, with a native development build on an iOS device or
  simulator. The native modules do not run in Expo Go.
- Node LTS, `git`, CocoaPods.
- For Android: Android SDK with NDK 27.1.12297006 (the one React Native pins),
  JDK 17, and `ANDROID_HOME` set. Devices and emulators must be 64-bit
  (`arm64-v8a` or `x86_64`).
- Expo dev-client, SDK 54+ (not Expo Go — a custom native module requires
  `expo prebuild` + a dev client).

## Getting started

```sh
git clone --recurse-submodules <this-repo-url>
cd subsurface-mobile
bun install
npx expo prebuild
npx expo run:ios      # onto a physical device
npx expo run:android  # onto a device or emulator
```

Simulator builds must keep code signing enabled. Use Xcode's default ad-hoc
simulator signing; do not pass `CODE_SIGNING_ALLOWED=NO` to `xcodebuild`.
Unsigned builds can launch but cannot use Keychain, so SSI sign-in fails with
“A required entitlement is not present.” For a direct simulator build, use
`CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=-`.

The native libraries the C++ modules link are committed prebuilt, per platform:
`modules/*/ios/vendor` (xcframeworks) and `modules/*/android/vendor` (static
archives per ABI). Rebuild them only when bumping a version, with the
`build-*.sh` script next to each.

The dive-site map is Apple Maps on iOS and, on Android, MapLibre with
[OpenFreeMap](https://openfreemap.org/) tiles, which need no API key. Everything else - import, profile, statistics, editing, export,
SSI and git sync - works the same.

## Downloading from SSI

Under Settings, SSI, Logbook, once signed in: choose SSI dives to add, replace the
logbook with all of them, or save them as a `.ssrf` file to share or open as a new
logbook. None of these writes to SSI.

## Production and testing app

iOS ships as two separately installable apps, so a build under test never
touches the logbook of the one you dive with (see
`plugins/with-ios-variants.js`):

| Build | Bundle identifier | Home screen | Icon | URL scheme |
| --- | --- | --- | --- | --- |
| `npx expo run:ios --device` (Debug) | `codes.mani.subsurface-react.dev` | Subsurface Dev | amber (`assets/subsurface-dev.icon`) | `subsurface-dev` |
| `npx expo run:ios --device --configuration Release` or Xcode Archive | `codes.mani.subsurface-react` | Subsurface | blue (`assets/subsurface.icon`) | `subsurface` |

Each bundle identifier has its own sandbox and keychain: the logbook, settings
and SSI credentials are not shared. Re-run `npx expo prebuild` after changing
the plugin or either icon.

## Tests

The logbook regression tests run in CI with Vitest. Run them separately with
`bun run test tests/e2e`. They restart the native core against temporary SSRF
files and check repeated imports, personal edits, profile samples, statistics,
deletion and undo.

The flows in `tests/e2e/*.yaml` drive the app itself with
[Maestro](https://maestro.dev). One command builds a standalone app and runs them, here on iOS:

```sh
bun run e2e:ios                        # prebuild, build, run every flow
bun run e2e:ios --skip-build           # run against the last build
bun run e2e:ios --skip-build sites     # one flow
```

Each flow starts from a fresh install, with an empty logbook or, when it is tagged
`seed`, with `tests/e2e/fixtures/logbook.ssrf`. That wipes the app's data, so the
script only ever uses simulators of its own ("Subsurface E2E 1" and "2"), which it
creates the first time. `E2E_WORKERS` sets how many run at once.

| Flow | Covers |
| --- | --- |
| `manual-dive` | form validation, discarding, adding, correcting and deleting a dive |
| `dive-edit` | the detail screen, editing a downloaded dive, the question before a change is dropped |
| `download` | choosing a dive computer, from its vendor on to the model |
| `search` | narrowing the list, no match |
| `long-list` | scrolling 60 trips to the oldest dive |
| `bulk-edit` | selecting, previewing, cancelling and applying a change to several dives |
| `trips` | grouping, renaming and ungrouping |
| `merge-undo` | merging neighbours, undo, redo |
| `sites` | validation, adding, editing and deleting a site |
| `statistics` | totals, the site filter, a chart, totals after a dive was deleted |
| `planner` | changing a plan, adding it to the log |
| `calculators` | nitrox and gas calculator |
| `equipment` | adding an item, assigning it to several dives, undo, archiving |
| `packing` | templates, a trip's list, packing progress |
| `settings` | switching units |
| `health` | Apple Health: permission, writing, an edit, removing |
| `shared-dive` | a dive another diver shared: cancel, save, and one at the same time as a dive in the log |
| `import` | a file handed over by another app: cancel, import, open; on Android also after the system killed the app |

Not covered: the download itself, over Bluetooth, git sync, SSI, Photos and the widgets.
They need a device, an account or a system permission. Their logic is tested with Vitest.

The same flows run on Android, except `health`:

```sh
bun run e2e:android                    # prebuild, build, run every flow
bun run e2e:android --skip-build sites # one flow, against the last build
```

This script has an emulator of its own too ("Subsurface_E2E", port 5580), which it creates
the first time and shuts down at the end; `--keep` leaves it running. It needs the SDK's
command line tools and the system image `system-images;android-36;google_apis;arm64-v8a`
(`x86_64` on an Intel Mac).

Give `scrollUntilVisible` a `timeout` of 60000: its default of 20 s is too short for a GitHub
runner.

A step that differs between the platforms is a file in `tests/e2e/shared`, or says so with
`when: platform`. The tag `ios` or `android` keeps a flow to one of them.

CI builds the iOS app and runs its flows every night, and on pull requests that change them
(`.github/workflows/e2e.yml`). A run can be started by hand for any branch from the Actions
tab. A failed flow gets a second try there; one that needed it is named in a warning. The
Android app is built on every pull request, but its flows run only locally: run them before
a release.

```sh
bun run test          # vitest: models + golden tests against the real core
bun run typecheck
bun run lint
```

The golden tests run the core itself against the logbooks in `subsurface/dives/`, so the
submodule must be checked out. For the dive computer download they build libdivecomputer and
`modules/ssrf-core/dc` for the host, which needs macOS with the Xcode command line tools.

```sh
modules/ssrf-core/scripts/build-dc-host.sh --asan   # or --tsan; prints the binary
DC_HOST_BINARY=<binary> bun run test tests/core/download.test.ts tests/dive-computer-download.test.ts
```

Run that after any change to `modules/ssrf-core/dc` or the pinned libdivecomputer: memory errors
and races there show up as rare silent data corruption rather than crashes.

Two things the suite structurally cannot check are written up as manual passes,
both with the values to compare against:

- [docs/device-acceptance.md](docs/device-acceptance.md) — gestures, the file
  picker, navigation-bar buttons, VoiceOver and large-log feel on a real device.
- [docs/interop-check.md](docs/interop-check.md) — opening a logbook the app
  exported in desktop Subsurface.

The app is distributed as a local dev-client build; the App Store route is not
pursued (see [docs/release.md](docs/release.md)).

## Development conventions

See [CLAUDE.md](CLAUDE.md) for the project invariants. In short: TypeScript
strict, ESLint + Prettier, every new source file starts with
`// AI-generated (Claude)`, no emojis, never edit anything under `subsurface/`.

Implementation is tracked task-by-task in [docs/tasks/](docs/tasks/) —
see [PROGRESS.md](docs/tasks/PROGRESS.md), and [PROGRESS-archive.md](docs/tasks/PROGRESS-archive.md) for older notes.

### Translations

Every user-facing string goes through i18next (`src/i18n`): `t('area.key')`
from `@/i18n`, in screens and presentation models alike. English is the source
(`src/i18n/locales/en`, one file per area); each other language is typed against
it, so a missing or extra key fails `tsc`, and `src/i18n/i18n.test.ts` checks
that every translation keeps the English placeholders. Counts use i18next's
plural keys (`_one`, `_other`) with a `count` option rather than assembling
words. Strings are looked up when shown, never cached in module constants (the
options of a list are made with `labelled()`). The widgets cannot load the
translations inside the extension, so their words travel in the widget props.
The system prompts' German texts are in `assets/locales/de.json`.

The formatters in `src/models` write their figures through `decimals()`, with a
comma in German. What leaves the app keeps the point: files, uploads, Apple
Health, the MCP server, map links and coordinates (`tests/decimal-point.test.ts`).

The core speaks English. Its names for the bins of a chart and its warnings
about a plan are put into the app's words where they come in
(`stats-chart-bins.ts`, `plan-texts.ts`). Not translated: its planner notes,
error messages and CSV headers, text written into the logbook or git commits,
and the MCP server's tool descriptions, which are for the AI client.

## License

GPL-2.0 — the Subsurface core is GPL-2.0, and linking it makes this app a
derivative work. See [LICENSE](LICENSE).
