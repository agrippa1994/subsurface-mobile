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
