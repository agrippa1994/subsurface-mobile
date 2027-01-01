# Progress

Update this checklist as tasks complete. A task is "done" only when its **Acceptance
criteria** pass. If blocked, leave it unchecked and add a note.

- [x] 00 — Overview & conventions read
- [~] 01 — Repo + Expo dev-client skeleton (code done; on-device build pending)
- [x] 02 — Native module scaffold (trivial JSI fn)
- [x] 03 — Vendor core subset + de-Qt shim compiles
- [x] 04 — iOS native deps link (libxml2/libxslt/sqlite3; libzip never needed, see 11)
- [x] 05 — JSI bridge + API implemented
- [x] 06 — TS models + vitest golden tests green
- [x] 07 — Navigation + dive list (read-only)
- [x] 08 — Dive detail + profile diagram (Skia)
- [x] 09 — Statistics screen
- [x] 10 — Editing: dives, dive sites, buddies
- [x] 11 — Suunto import + SSRF import/export
- [~] 12 — Polish + TestFlight beta (polish, robustness, release config done;
      TestFlight upload blocked on an Apple Developer account)
- [~] 13 — Android parity (own Compose UI, runs on an emulator; physical-device pass pending)
- [~] 14 — Dive computer download (done up to a real dive computer, which nobody has tried yet)

## Notes / blockers

Notes up to 2026-12-03 are in [PROGRESS-archive.md](PROGRESS-archive.md).

- 2027-01-01 - **The core is TypeScript.** The C++ core, its shim, patches and bindings are gone,
  with libxml2, libxslt and SQLite. `modules/ssrf-core/src/core` is a port of it, behind the same
  `call(method, json)`. Native code is left for dive computers (`modules/ssrf-core/dc`:
  libdivecomputer, Bluetooth and a thin layer that hands each dive over as JSON) and git. See
  `modules/ssrf-core/PORT.md` for where the port differs, and for the tests that hold it to the C++.

  Time in Hermes 260318099.0.5 on a Mac, against the C++ built with -O2, in ms:

  | | C++ | TypeScript |
  | --- | --- | --- |
  | load 186 dives (6.8 MB) | 143 | 1,140, in slices |
  | load 300 dives (16.7 MB) | 520 | 2,660, in slices |
  | profile, 186 dives | 14 to 25 | 27 to 47 |
  | profile after 300 days of diving, first time | 59 | 1,320 |
  | edit, undo, save | up to 5 | up to 5 |

  A load no longer has a thread of its own: it gives way to the screen every 8 ms.

  The end-to-end flows pass on Android (17), and on iOS 27.2 but for `bulk-edit`, which fails the
  same way on the commit before the port: the search field lies over "Select all results".

  **Not verified:** a physical device, its load time above all, and a real dive computer.

- 2026-12-22 - **End-to-end suite and cleanup.** `bun run e2e:ios` builds a Release app and
  runs 14 Maestro flows on simulators of its own, each from a fresh install (see README,
  Tests). Fixed on the way:

  - A file whose name holds `#` or `?` could not be imported: paths and URIs were converted
    by hand in several places, in two ways. All go through `src/lib/native-path.ts` now.
  - Text fields had no accessibility label on iOS.
  - A screen that had been open before the log changed came back with the old data: the
    query client never re-read an invalidated query on mount.
  - The nitrox and gas calculators showed some English text in the German app.
  - The bulk edit review and the equipment screens formatted dates apart from the rest.

  Structure: `cpp/bindings/api.cpp` (2,227 lines) keeps the dispatch, loading, profile and
  export; arguments, trips, merging, dive edits, statistics and imports have files of their
  own. The dive detail screen moved from the route file to `src/features/dives/detail/`.
  New native files need a `npx expo prebuild` before the next iOS build.

  **Not verified.** The Android app was not built or run; iPad; a physical device.

- 2026-12-23 - **iOS build on GitHub**: `e2e.yml` builds the app with Xcode 27 and runs the
  iOS flows nightly, on pull requests that change them, and by hand. It uses a standard
  runner, which is free for a public repository. This replaces the decision of 2026-12-22
  below. **Not verified:** the run on GitHub.

- 2026-12-22 - **CI**: `test.yml` builds the Android app on every pull request. The iOS app
  is not built on GitHub, to keep an open source project free of its cost; the e2e flows
  run locally. The performance tests compare a small log with a large one
  (tests/harness/growth.ts) instead of holding a time in milliseconds, which a busy
  runner missed. **Not verified:** the Android job on GitHub.

- 2026-12-22 - **Edits and git sync on large logs.**
  - An edit of known dives serializes those dives and puts them into the text the undo
    history keeps of the log; a save writes that text. At 1,000 dives an edit went from
    336 ms to under 1 ms and its save from 331 ms to about 45 ms. Other changes serialize
    the log once instead of twice. The host build compares every such shortcut with a full
    serialization (`verify()` in cpp/bindings/history.cpp), so all tests check it.
  - A sync keeps the server's book on disk: git extracts, the file system copies and
    hashes. Only JSON is read into JS, where the logbook and every attachment were.
  - The smoke functions of tasks 02 and 03 are gone from the shipped native module.

  Verified in the simulator against a local SSH server: first push, taking a server change,
  a 5 MB attachment, and a merge of edits on both sides.

- 2026-12-22 - **Background core calls, one core API, layers, no web version.**
  - Loading, importing, accepting a download, undo, redo and replacing the logbook run on a
    thread of their own (`callAsync`, `background` in `modules/ssrf-core/src/index.ts`), one
    after the other. They take as long as before, but the screen goes on moving. The core
    still does one thing at a time: a call on the JS thread meanwhile waits.
  - `src/methods.ts` and `src/api.ts` are the only TypeScript description of the core API;
    the test harness runs the same functions. `tests/contract.test.ts` calls every method
    and holds the reply against its type. It found one field nobody read (`xUnit`).
  - The web version is gone, with its 23 fallback screens. The iOS version of a file is the
    plain `x.tsx`; Android overrides it with `x.android.tsx`.
  - ESLint enforces the order of the layers (see README, Architecture). Screens that more
    than one route shows moved from `src/app` to `src/features`.
  - `subsurface.xml` holds no real sites, people, dates or device ids any more. Earlier
    versions of the file remain in the git history.

- 2026-12-22 - **Undo without parsing the log, and Android checked.**
  - An undo or redo parses only the dives that differ, into the log that is there. At 1,000
    dives it went from 1.3 s to 4 ms, and deleting a dive from 340 ms to under 1 ms. The
    host build compares each such undo with a parse of the whole log (`verify_swap()`).
  - A profile no screen shows is dropped from the query cache after five minutes.
  - Older notes of this file are in PROGRESS-archive.md.

- 2026-12-22 - **End-to-end flows on Android.** `bun run e2e:android` runs the 15 flows that
  are not about Apple Health on an emulator of its own. The import flow opens
  a `content://` URL. Value and menu rows of the Compose screens now have one spoken
  description, label and value, as on iOS.

  Fixed on the way: a file opened with the app was dropped without a word when Android had
  killed the app in the background. The app starts again with its first intent and gets the
  file before the JS side listens (`takeEarlyFile` in use-incoming-files.ts).

  And a crash, seen when saving a packing list: a header that changes while its screen
  closes was laid out once more after Android had started to remove it. The guard is
  `patches/react-native-screens@4.30.1.patch`; look whether it is still needed when the
  package is updated.

  **Not verified:** a physical device.

- 2026-12-22 - **Every change to a large log is quick.** The undo history has the serializer
  ask for each dive's text (`save_dives_hook`, patch 0011) and hands out what it has kept
  for those a change does not touch (`touched_dives` in cpp/bindings/history.cpp). An undo
  makes the sites and trips anew and moves the unchanged dives into them.

  | 1,000 dives, on a Mac | before | after |
  | --- | --- | --- |
  | change a date, add a dive, edit a trip or a site | 340 ms | about 1 ms |
  | undo a change to a site or a trip | 1.3 s | about 10 ms |

  Three seconds after a load the history takes the log in, in the background
  (`primeHistory`), for the first change not to wait 380 ms for it. The log's text is then
  in memory from there on, not only from the first change. An import and a merge of dives
  still serialize the whole log.

  Fixed on the way: a dive in a trip that an undo put back showed a CNS that counted dives
  of other trips, until the log was loaded again. The file was right. `tests/undo-samples.test.ts`
  found it: every kind of change, undone and redone on every sample log.

- 2026-12-22 - **The iOS dive list scrolls smoothly again.** `List.ForEach` recycles rows, and
  since it came in the list lost twice the frames. Rows are now mounted from the top down
  and stay, 200 ahead of any scrolling and more on the way (`use-mounted-rows.ts`).

  | Time lost to late frames, in the simulator | all rows at once | recycled | now |
  | --- | --- | --- | --- |
  | 186 dives, 15 flings | 0.5 s | 1.0 to 1.4 s | 0.5 s |
  | 3,000 dives in trips, 30 flings | 9.6 s, 1.7 GB | not measured | 1.6 s, 352 MB |

- 2026-12-23 - **One place for each thing.** A cleanup of the whole app, without new features:
  - A method of the core is one row of a table in `api.cpp` (`methods.h`): what it does to the
    log, what its undo needs. `bulkEdit` and `linkDiveMedia` are gone; `updateDives` does both.
  - Every change to the logbook goes through `commitLogbook` (`src/lib/logbook-write.ts`), and
    every "has it changed since?" through `logbookStamp`.
  - The git client is shared C++ (`modules/git-sync/cpp`), as the core is. The two bridges
    only convert.
  - Units, settings, the profile's optional curves and the editors' patches are each declared
    in one table. `stats-chart.cpp`, `ssrf-import.ts` and the Health sync are split.
  - Whole screens moved from `src/app` to `src/features`. The planner has one screen for both
    platforms, over sections of each.

  Seen on the way: a photo match no longer reports a part of its links as saved, which only
  development builds without `linkDiveMedia` could cause.

  Fixed on the way: on Android, a file opened from another app could stop every later import.
  React Native loses an alert that is asked for while the app is still paused behind the
  "Open with" chooser, and the import waited for its answer. `src/lib/when-active.ts` waits
  for the app to be in front first.

- 2026-12-23 - **A review of the whole code base, carried out.** Fewer places for each thing
  again, and the bugs that hid between them:
  - Saving. A change is written at once, by `commitLogbook`; the delay before a save and the
    calls to `flush()` in the screens are gone. A save that fails says so on any screen, with
    "Try again" (`src/hooks/use-logbook-saving.ts`). Fixed: after editing or deleting a dive
    nothing said so, and a dive or a plan whose save failed was added again by the next try.
  - One filter of dives, in the core (`cpp/bindings/dive-filter.cpp`): `listDives` takes it as
    `getStatistics` does. Fixed: "höhle" did not find "HÖHLE" in the statistics.
  - `api.cpp` holds the table of methods and the reply; the methods are in a file each.
    `importSuunto`, `getLastError`, `dcDetect` and the `imperial` switches are gone. The types
    are in `modules/ssrf-core/src/types/`.
  - A chart of the statistics has the shape of its family (`src/types/stats-chart.ts`), not
    one shape with optional fields. Fixed: VoiceOver read the number of dives in a dot chart
    as a depth.
  - The git module has one entry point too (`cpp/git-sync-call.h`). A sync decides in one place
    (`planSync`) and hands the server's logbook on as a value.
  - The dive form, for a new dive and for an old one, is one model (`src/models/dive-form.ts`).
  - Screens reach the native modules through `src/lib` and `src/queries`, which ESLint checks.
  - The `ui` texts moved to `common` and to the namespaces of their screens.

  Checked: the type check, lint, all tests, the AddressSanitizer sweep, and the end-to-end flows
  in the simulator (16) and the Android emulator (15). **Not verified:** a physical device, a
  sync over SSH, and a real dive computer.

- 2026-12-23 - **Sharing a dive.** "Share dive" on the dive screen writes an `.ssrf` file of
  one dive and its site (`cpp/bindings/share.cpp`), for the share sheet. A mark on its root
  element tells the app that it is not a logbook; desktop Subsurface ignores it.
  - Left out: the number, trip, photos, the `ssi` tag, the `gear:` tags, and the
    fingerprints of the sender's dive computers. Notes, buddies, suit and weights go along.
  - Opening it, or importing it in Settings, shows the editor first (`shared-dive-screen.tsx`,
    the sheet of "Add dive"). Save adds the dive with its site as one undo step; Cancel
    leaves the logbook alone. The number is one above the highest in the log.
  - A dive already there at the same time is asked about, and never merged with.
  - After a review: the editor reads a copy of the file its route names
    (`src/lib/shared-dive-file.ts`), what a file is gets decided in one place
    (`inspect-file.ts`), and the site is written by the core's own function (patch 0013).
  - Fixed on the way: a file opened while a dive was on screen put a second dive list over it.

- 2026-12-23 - **A second review of the whole code base, carried out.** What was written down
  several times, and had come to disagree, is written down once:
  - A form is written once, for both platforms (`src/components/native-rows`): SwiftUI on iOS,
    Compose on Android, with the same props. A test holds the two together. The planner, the
    calculators, Settings, the surface GF, the statistics builder and the trip picker lost
    their second file, about 1,200 lines in all.
  - Time: `wall-clock.ts` is the one way from a dive's `when` to a real moment and back, by the
    zone of that moment. Durations are written by `duration.ts`, gases named by `gas.ts`.
  - "The latest dive" is `latestDive()`, and a planned dive is none. The core's `surfaceGf` takes
    the dive it is asked about.
  - Core: an edit says itself which dives it changed (`edit-step.h`), so nothing has to guess it
    from the arguments (`edit-notes.cpp` is gone). `updateDive` is `updateDives` with one row.
    An argument out of range is refused, not cut to 32 bits (`args.h`). `history.cpp` and
    `ble-stream.cpp` are split.
  - Files are read and written through `src/lib/files.ts`, the keychain through
    `src/lib/keychain.ts`, and the stores are made by `src/lib/store.ts`. ESLint finds a promise
    nobody waits for, and keeps the native modules from importing the app.
  - A symbol that Android has no drawing for does not compile (`src/constants/symbols.ts`).

  Fixed by it:
  - Planning a dive for later today made the live surface GF card disappear.
  - Around a clock change, widgets, photo matches and the planner were an hour off.
  - Five files were written without waiting for them, among them the settings of the git sync,
    which it reads again right after a changed host key is trusted.
  - A refused edit of one dive could leave a part of it in the logbook.
  - Two hours less half a minute read "1 h 60 min". A gas of 21.0 % read "EAN21" on the dive
    screen and "Air" elsewhere.
  - iOS: the pO2 limits, the setpoint and the SAC factor of the planner could not be changed. The
    native stepper takes whole numbers only and rounded their step to 0.
  - Android: an SSH key with a passphrase could not be imported, passwords were not filled in, and
    three icons were missing.
  - German: "average", "(+2 more)", "Altitude" and two sentences of the planner were in English.

  Checked: the type check, lint, all tests, the AddressSanitizer sweep and the whole suite on
  that build, and the end-to-end flows in the simulator (17) and the Android emulator (16). The
  eleven screens were looked at on both, and a key with a passphrase was imported on Android.
  **Not verified:** a physical device, VoiceOver and TalkBack by ear, and a sync over SSH.

- 2026-12-25 - **A third review of the whole code base, carried out.** Rules every caller had to
  remember are kept by one function now, and what TypeScript worked out again is asked of the core:
  - `commitLogbook` waits for the logbook to be loaded, and what was reviewed is compared with the
    logbook in the same step that changes it.
  - The statistics overview draws the core's charts, as Explore does, and the widgets take their
    totals from `getStatistics`. The core sends the name and the unit of an axis, not a sentence.
  - The dive screens are described once for the three stacks they open in
    (`src/features/dives/dive-stack.tsx`); their routes are one line each.
  - The names of undo steps are one table over `HISTORY_KINDS`, which a test compares with the
    methods of the core.
  - Attachments: `src/models/attachments.ts` and `src/lib/attachments.ts` say where they are and
    what is allowed. A book is staged first and then restored (`src/lib/logbook-file.ts`).
  - Header buttons and menus are data (`src/components/header-menu.ts`). A sheet, a row to tick, a
    text button, a chart over the whole screen and the editor of a list are one component each in
    `src/components`.
  - A setting is declared once, with its default and its range, and the core converts altitude to
    pressure. Each section of Settings asks its own hook. Texts are looked up where they are drawn.
  - Core: `parse_xml()` is the only way in for XML, `fold_case()` the only table of upper and lower
    case. `ssrf-smoke api` is gone, the tests cover it.

  Fixed by it:
  - Importing the certificate for Wallet waited forever if the file picker failed, for example
    after a double tap. Every imported logbook left a copy in the cache.
  - German: the axes of the charts were in English.
  - The overview left out years without dives, and the widget's average depth was not the one of
    the statistics.
  - The map of the SSI sites opened near Africa for sites on both sides of the date line, and
    distances were in kilometres whatever the units. On an iPad, a map of sites far apart could
    show the other side of the globe (`WORLD_ZOOM` in `map-camera.ts`).
  - An SSI logbook downloaded in the evening in America was named after the next day.
  - A dive site or a vendor took two taps while the keyboard was open.
  - Android: the header menus of Sites and of the SSI browser were dialogs.

  Checked: the type check, lint, all tests, the AddressSanitizer sweep and all tests of the core on
  that build, and the end-to-end flows in the simulator (17) and the Android emulator (16). The
  changed screens were looked at on an iPhone, an iPad and Android, in English, German and dark
  mode. **Not verified:** a physical device, a dive computer, and what needs an SSI account.

  Older bugs were seen on the devices. The next entry has them.

- 2026-12-26 - **The bugs seen on the devices during that review, fixed.**
  - iOS: with a menu or a photo open over the full-screen chart, turning the phone back left the app
    black until it was killed. The chart is no modal any more: it is drawn over the navigation
    (`src/components/cover-host.tsx`), so what UIKit presents lies over it and can stay.
  - A phone turns only while the screen in front wants it (`src/lib/orientation-lock.ts`). A dive
    opened from the site of another one took landscape from the first, and other screens turned as
    long as a dive was open somewhere.
  - Photos: thumbnails were missing wherever Photos had nothing for `.fastFormat`. The close button
    of the viewer was black on black.
  - Leaving an editor with changes asks first, in one way for dives, trips, sites, equipment,
    configurations and packing lists (`src/hooks/use-discard-question.ts`). Most dropped them.
  - Dive computer download: choosing a vendor goes on to its models, in the same sheet.
  - Sites: text behind coordinates is refused. The W of "134.45 Wall" was west.
  - SSI: Settings knows at once of a catalogue that was downloaded. While it loads the screen says
    so, and a list without a match does too. Names are free of HTML entities; the stored catalogue
    is built again once, in the background. On a site's page the axes have room for long figures
    and a vertical drag scrolls. A map comes back where it was (`platform-map.ios.tsx`).
  - iOS: the title of the selection keeps its count, names in rows with five stars use the free
    width, and VoiceOver passes over symbols. A form in a short sheet lost its first rows.
  - The keyboard covered the field that was typed in: on Android in every form and sheet, since the
    app is drawn edge to edge and the window no longer shrinks for it; on iOS in the forms that
    lacked a setting, and in long notes. One page serves all forms (`src/components/form-page.tsx`),
    and a sheet ends at the keyboard (`src/components/sheet.tsx`).
  - iPad: the tiles of the statistics keep two columns after turning, and the surface GF chart uses
    the width there is. A profile that was out of sight while the system changed between light and
    dark has the new colours.
  - Ratings are stars in every list, and filled ones on Android too.
  - German: a decimal comma in every figure the app shows (`decimals()` in `src/i18n`), the names of
    the core's bins (`stats-chart-bins.ts`) and the planner's warnings (`plan-texts.ts`). What
    leaves the app keeps the point, which `tests/decimal-point.test.ts` checks.
  - Android: a menu closes with its screen (`src/components/material/use-menu-open.ts`). One that
    came up late lay unseen over the next screen and took a tap.
  - "Open logbook" keeps no copy of the old logbook any more. It was in a folder of its own,
    `Documents/replaced-<uuid>`, that nothing in the app could open. The next start removes those of
    earlier versions. A git sync still keeps the last one it replaced (`logbook-retired`).

  Checked: the type check, lint, all tests, and the end-to-end flows in the simulator (18, one of
  them new) and the Android emulator (17). Each bug was seen on a device or in a test before the fix
  and gone after it. **Not verified:** a physical device, a photo that is only in iCloud, VoiceOver
  and TalkBack by ear, a dive computer, and what needs an SSI account.

  Still open, all small:
  - iPad: with a dive open, a change of tab and back can put its title into a row of its own.
  - Android: the search field in a header stays white if the system turns from dark to light while
    the app runs.
  - A packing template with one item says "1 Items". A tap on a cluster of the SSI map zooms in
    less in landscape.
  - German: progress and errors of a dive computer download are in English, and a trip of one day in
    the statistics reads "9 März 2021".
