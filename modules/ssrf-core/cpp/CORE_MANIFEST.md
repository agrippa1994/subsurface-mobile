# Core manifest

What of the Subsurface core this module compiles, what had to be patched, and
what the shim replaces. Keep this file accurate: it is the only record of how
far the mobile build diverges from upstream.

## Pins

| Component | Pin |
| --- | --- |
| `subsurface/` submodule | `e6ebf3c5e` ("stats: Exclude rounding padding from high-DPI label textures") |
| Core version string | `6.0.5873` (from `subsurface/scripts/get-version.sh`) |
| `subsurface/libdivecomputer` submodule | `66c395283` — 0.10.0-devel-Subsurface-NG |

## How the build is assembled

`subsurface/` is read-only. `scripts/vendor-core.mjs` copies the subset into
`cpp/generated/` (git-ignored), applies `patches/*.patch`, then overlays
`cpp/shim/override/`. The Expo config plugin `plugin/withSsrfCore.js` runs it
before `pod install`; `scripts/build-host.sh` runs it for the host build.

Include order matters: the core includes its headers by bare name, so an
overridden header wins by replacing the copy in `cpp/generated/core/`.

## Compiled core sources (45)

**Model** — `dive.cpp`, `divecomputer.cpp`, `divelist.cpp`, `divelog.cpp`,
`divesite.cpp`, `device.cpp`, `equipment.cpp`, `event.cpp`, `eventtype.cpp`,
`gas.cpp`, `gas-model.cpp`, `picture.cpp`, `sample.cpp`, `tag.cpp`,
`taxonomy.cpp`, `trip.cpp`, `triptable.cpp`, `units.cpp`, `pref.cpp`

**Format** — `parse.cpp`, `parse-xml.cpp`, `save-xml.cpp`, `save-profiledata.cpp`,
`xmlparams.cpp`,
`filterpresettable.cpp`, `membuffer.cpp`, `time.cpp`, `subsurface-string.cpp`,
`strtod.cpp`, `errorhelper.cpp`, `sha1.cpp`, `version.cpp`

**Importers** — `import-suunto.cpp`, `import-suunto-json.cpp`

**Download** — `libdivecomputer.cpp`, `tankgasguess.cpp` (Qt-free; guesses each tank's gas mix when `prefs.guess_tank_gasmixes` asks for it)

**Math** — `deco.cpp`, `planner.cpp`, `plannernotes.cpp`, `profile.cpp`,
`gaspressures.cpp`, `po2.cpp`, `statistics.cpp`

**Configurable statistics** - `stats/statsvariables.cpp`, `stats/statsstate.cpp`, with
`stats/statsvariables.h`, `stats/statsstate.h` and `stats/statstranslations.h`. Compiled
byte-identical to upstream, against the `QString` stand-in below; no patch. The rest of
`stats/` (the series, axes and items, `statsview.cpp`) draws through Qt Quick and is not
compiled. `bindings/stats-plot.cpp` ports the data half of `StatsView::plot*`, and the
slice selection of the `PieSeries` constructor.

All headers in `subsurface/core/*.h` are copied (they include each other by
bare name; cherry-picking them would only add churn).

Deliberately excluded: `cloudstorage`, `git-access`, `configuredivecomputer*` and
`ostc*` (dive computer settings and firmware), `downloadfromdcthread`, `qt-ble`,
`qtserialbluetooth` and `btdiscovery` (Qt; replaced, see below), `file.cpp`
(multi-format/zip dispatch: the module dispatches on file *contents* in
`cpp/bindings/import.cpp` instead, and it needs neither libzip nor the desktop's
CSV/binary importers), image/video, and everything under
`desktop-widgets/`, `qt-models/`, `mobile-widgets/`.

## libdivecomputer

Built from source as part of the module, on every platform. `scripts/vendor-core.mjs`
reads the source list out of upstream's `libdivecomputer/src/Makefile.am`, so a backend
added by a submodule bump comes along, and copies it to `cpp/generated/libdivecomputer/src/`
(189 files; only `serial_win32.c` and the `.rc` file are left out). `version.h` is
generated from `version.h.in` with the three numbers read out of `configure.ac`, and
`config.h` is written by the same script instead of running configure, so everything
optional stays off: no libusb, libmtp, hidapi, BlueZ or IrDA. All three builds compile it
with `-DHAVE_CONFIG_H`. Its private headers are excluded from the pod (`exclude_files`):
they are found next to the sources, and `timer.h` or `platform.h` have no business in the
pod's flat header map.

The transports it reaches are the custom streams. Today that is BLE.

## The download path

| Piece | Origin | Role |
| --- | --- | --- |
| `core/libdivecomputer.cpp` | upstream, patch 0008 | Dive parsing, fingerprints, stopping at the first known dive. |
| `bindings/ble-stream.cpp` | new, a port of `core/qt-ble.cpp` | The libdivecomputer iostream: Heinrichs Weikamp credits, the packet queue, timeouts, cancel. Defines `ble_packet_open`. |
| `bindings/gatt-services.cpp` | new; tables from `core/qt-ble.cpp` | Which GATT service of a dive computer carries its data, and which characteristics. |
| `bindings/gatt-driver.h` | new | The seam a platform implements: connect, discover, subscribe, write, read. |
| `ios/SsrfGattDriver.mm` | new | CoreBluetooth. |
| `android/.../SsrfGattDriver.kt` | new | BluetoothGatt, through `ssrfcore-jni.cpp`. |
| `tests/fake-dive-computer.cpp` | new, host only | A simulated Deep Six Excursion on the real protocol. |
| `bindings/dc-detect.cpp` | new; tables from `core/btdiscovery.cpp` | Vendor and product from a Bluetooth name. Falls back on libdivecomputer's own filters, which upstream does not. |
| `bindings/download.cpp` | new | The session behind the `dc*` and `ble*` methods, replacing `DownloadThread` and `DiveImportedModel`. |

The download runs on its own thread, and shares `divelog` and `fingerprints` with
`ssrf::call()` on the JS thread. `ssrf-core-lock.h` is the lock: `call()` holds it
throughout, patch 0008 takes it around `dive_cb` and the fingerprint lookup and store, and
it is never held across device I/O. `build-host.sh --tsan` checks this; see
`tests/dive-computer-download.test.ts`.

Divergences from `qt-ble.cpp`: characteristics are matched by UUID, not by index, for the
Heinrichs Weikamp computers; credits are topped up from the download thread, since a
driver callback must not block; a notify characteristic needs no separately discovered
descriptor. Like upstream, `DC_IOCTL_BLE_GET_PINCODE` and the access code are answered with
"unsupported", which leaves the Pelagic i330R and DSX as far as the legacy app gets with
them. `DC_IOCTL_BLE_CHARACTERISTIC_WRITE` is implemented, which upstream's is not.

`serial_usb_android_open`, which upstream's `divecomputer_device_open` refers to on Android,
is a stub returning `DC_STATUS_UNSUPPORTED` in `ble-stream.cpp`: no download asks for it.

## Patches (build-time, `patches/`)

| Patch | Files | What and why |
| --- | --- | --- |
| `0001-strip-qt-metatype-declarations` | `dive.h`, `divesite.h`, `trip.h`, `triptable.h` | Each ends with `#include <QObject>` + `Q_DECLARE_METATYPE` for the desktop's QVariant plumbing. Only Qt reference in those headers. |
| `0002-qt-free-eventtype-and-helpers` | `eventtype.{h,cpp}` | The one file in the subset whose *interface* is `QString`. Ported to `std::string`; `QStringLiteral("%1 (%2)").arg()` becomes concatenation, `gettextFromC::tr()` becomes `translate()`. |
| `0003-profile-use-std-mutex` | `profile.cpp` | `QMutex planLock` guards the shared deco planner state, used only via `lock()`/`unlock()`. `std::mutex` has the same interface for both. |
| `0004-device-decode-fingerprint-without-qt` | `device.cpp` | Only Qt use is `QByteArray::fromHex()` when reading a dive computer fingerprint back from the log. Replaced with an inline nibble decoder that skips non-hex characters, as Qt does. |
| `0006-xslt-match-namespace-declaration` | `parse-xml.cpp` | Also not a Qt patch. `test_xslt_transforms()` selects the Suunto DM4 stylesheet on root `<Dive>` *plus an "xmlns" attribute*, tested with `xmlGetProp()`. libxml2 keeps namespace declarations in `nsDef`, not in the property list, so that test never fires and a Suunto DM4 XML export parses to zero dives. Looks at `nsDef` instead. Report upstream. |
| `0007-suunto-json-without-fit` | `import-suunto-json.cpp` | Guts `patch_from_fit()` (parses the paired `.fit` through `libdc_buffer_parser()`, i.e. the libdivecomputer download path this build does not compile) and drops `suunto_json_fit_pair_import()` (desktop multi-file selection; needs QFile/QFileInfo and `file.cpp`'s `readfile()`). The JSON-to-dive mapping itself is compiled unchanged. Cost: a dive whose gas mix lives only in the FIT file imports as air. |

| `0008-libdivecomputer-download-without-qt` | `libdivecomputer.{h,cpp}` | Compiles the downloader without Qt and for threads: BLE on, no QString address sniffing, the core lock around what touches shared state, an atomic cancel flag, and the progress callback called on every `DC_EVENT_PROGRESS`. The parsing and fingerprint logic are unchanged. |
| `0009-merge-samples-absent-sensor` | `core/dive.cpp` | `merge_samples()` read before the start of the cylinder map for a slot holding `NO_SENSOR`, and could write the value read into the sample. Skips those slots, as `sensors_renumber()` does. A bug fix worth sending upstream. |

| `0010-planner-wait-until-relative-to-the-stop` | `planner.cpp` | Not a Qt patch. `wait_until()`'s two-day limit is on the dive's clock rather than the stop's, so past 48 hours of runtime it returns a time before the clock, `plan()` turns that into a negative leap, and the recursion never ends: a stack overflow, on a 300 m VPM-B trimix plan. Measures from the start of the stop. Dives under two days plan the same (`tests/planner.test.ts` holds `testplan.cpp`'s runtimes). Report upstream. |
| `0011-save-xml-expose-save-dives-buffer` | `save-xml.cpp` | Not a Qt patch. Removes `static` from `save_dives_buffer()` so that the undo history (`bindings/history.cpp`) can serialize the log to memory. A temporary file per edit would be disk writes for nothing, and a way for an edit to fail on a full disk. Adds `save_dives_hook`, through which the history writes the dives from the texts it has kept. |
| `0012-save-xml-expose-transform-xslt` | `save-xml.cpp` | Not a Qt patch. Removes `static` from `transform_xslt()`, so `exportDiveCSV` can hand the CSV stylesheets one unit per quantity (see `xslt-0001` below). `export_dives_xslt()` passes only `units`. Applies after 0011. |
| `0013-save-xml-expose-save-one-dive-site` | `save-xml.cpp` | Not a Qt patch. Removes `static` from `save_one_dive_site()`, so that `exportSharedDive` can write a dive's site without the settings `save_dives_buffer()` puts beside it. Applies after 0012. |
| `0014-import-find-dives-in-any-trip` | `divelog.cpp`, `divelist.h` | Not a Qt patch. Makes `merge_two_dives()` public. An imported trip was merged into the first trip within three days of it, and its dives looked for in that trip only, so merging a log with itself duplicated dives; manually added dives were never recognized. With `merge_all_trips`, each dive is now looked for in the whole log first, and a manual one is the same if time, duration and depth are (`tests/import-export.test.ts`). Report upstream. |

A patch that stops applying fails the build. That is intended: it is the signal
that the submodule pin moved under a hand-written assumption.

## Replaced headers (`cpp/shim/override/`)

| Header | Replaced because | Kept surface |
| --- | --- | --- |
| `gettext.h` | Adds `QT_TRANSLATE_NOOP`, which `dive.cpp` / `equipment.cpp` use while including only this header (they get it via Qt upstream). | `translate()`, `trGettext()` |
| `gettextfromc.h` | Upstream is a `Q_DECLARE_TR_FUNCTIONS` class returning `QString`. | `gettextFromC::tr()` returning `translated_string` (a `std::string` that also answers `toStdString()`) |
| `format.h` | Declares QString formatters alongside the std ones. | `format_string_std`, `vformat_string_std`, `casprintf_loc` |
| `string-format.h` | ~70 QString/QStringList formatters for the desktop UI. | `printGPSCoordsC`, `get_dive_date_c_string`, and what the statistics variables read (see `stats-helpers.cpp`) |
| `qthelper.h` | The desktop grab bag: QLocale formatting, Qt resources, proxies, cloud reachability, thumbnails. | `string_to_{weight,depth,pressure,volume,fraction}`, `get_dive_datetime_from_isostring`, `get_current_date`, `get_stylesheet`, `set_xslt_directory`, `subsurface_user_agent`, `get_file_name`, `local_file_path`, `emit_reset_signal`, `subsurface_mkdir`, `get_gas_string` |
| `fulltext.h` | QString word cache for the desktop dive list. | `full_text_cache`, `FullTextQuery`, `StringFilterMode`, the register/unregister entry points |
| `divefilter.h` | Declares the `DiveFilter` singleton driving the desktop list. | `FilterData` (the payload of a filter preset, which is part of the file format) |
| `filterconstraint.h` | `QStringList *` inside the constraint union plus a large translated-label API. | Enums, `filter_constraint` with `std::vector<std::string> *`, token conversions, `filter_constraint_data_to_string` |
| `selection.h` | `QVector` selection API and Qt signalling. | `current_dive`, `amount_selected`, `select_single_dive`, `select_newest_visible_dive`, `clear_selection`, `getDiveSelection` |
| `git-access.h` | Includes `git2.h`; cloud/git logbooks are out of scope. | Cloud host macros, `git_info`, `is_git_repository` (always false), `git_save_dives` (upstream's three-argument signature), `clear_git_id`, `set_git_id` |
| `settings/qPrefDiveComputer.h` | QSettings-backed preference object. | `device()` — empty: the remembered dive computers live in `settings.json` (`src/models/settings.ts`) |

`cpp/shim/include/QJsonDocument`, `QJsonObject`, `QJsonArray` and `QJsonValue`
are stand-ins over `nlohmann::json` (`ssrf-qjson.h`), plus the `QString` and
`QByteArray` surface that goes with them. `import-suunto-json.cpp` is the only
file that includes them, and with them it compiles unchanged - which is the
point: the JSON-to-dive mapping is ~700 lines of Suunto knowledge that must not
be reimplemented. Only what that file calls is provided; Qt's JSON API is far
larger.

`cpp/shim/include/ssrf-qstring.h` is that `QString`, grown to what `stats/statsvariables.cpp`
and `stats/statsstate.cpp` call, with `QObject`, `QLocale`, `QStringList`, `QStringLiteral`
and `Q_OBJECT`, reached through same-named headers. A single class for all of them: two
QStrings would have the linker merge their inline functions. Where it differs from Qt: text
is UTF-8, so `<` orders by code point rather than UTF-16 unit; case-insensitive comparison
folds ASCII, Latin-1, Latin Extended-A, Greek and Cyrillic rather than all of Unicode; and
numbers format in the C locale with no group separator. Together these can change the order
of two site names that differ only in the case of another script, and how a label is
written, never a count.

`cpp/shim/include/QtGlobal` and `cpp/shim/include/QtCore` are stand-ins on the
include path: `gas.cpp`, `tag.cpp`, `taxonomy.cpp` and `time.cpp` include them
for `QT_TRANSLATE_NOOP` alone, and providing the macro from a same-named header
leaves those four files byte-identical to upstream.

`cpp/shim/include/ssrf-stdlib-compat.h` is force-included (`-include`) into every
translation unit. It supplies `<numeric>`, which several core files rely on
arriving transitively through a Qt header.

## Shimmed implementations (`cpp/shim/`)

| File | Provides | Divergence from upstream worth knowing |
| --- | --- | --- |
| `gettext.cpp` | `trGettext`, `set_month_names` | Identity, except the twelve short month names, which map to the device region's once `configure({ monthNames })` has set them (statistics binners, trip titles). Other localization is deferred to the TypeScript layer. |
| `format.cpp` | the `std::string` formatters | Formats in the **C locale**. Upstream routes through `QString::arg()` and formats per `QLocale`. Every consumer in the subset writes XML or a log line, where a localized decimal separator would be a bug. |
| `string-format.cpp` | `printGPSCoordsC`, `get_dive_date_c_string` | `get_dive_date_c_string` renders fixed `YYYY-MM-DD HH:MM` in UTC instead of `prefs.date_format_short` via QLocale. |
| `qthelper.cpp` | the qthelper corner above, and `subsurface_mkdir` | `string_to_*` match upstream except that the **localized** unit suffixes ("kg"/"lbs"/"m"/"ft"/…) are only recognized in English. `get_current_date` maps the common `prefs.date_format_short` patterns onto `strftime`. `get_stylesheet` reads from the directory set by `set_xslt_directory()` instead of Qt resources. |
| `fulltext.cpp` | no-op index, `FullTextQuery` | Indexing is a no-op; the query keeps its text so presets round-trip. Tokenizer splits on whitespace rather than Qt's Unicode-aware folding. |
| `filterconstraint.cpp` | the tokens, ctors and `data_to_string` | Port of ~200 of upstream's 1112 lines. The token tables are byte-identical (they land in the file). Numerical defaults for a *newly created* constraint are a neutral 0..0 instead of upstream's per-unit ranges — nothing in the mobile build creates constraints. |
| `filterpreset.cpp` | `filter_preset` methods | Straight port; only the QString round trip disappears. |
| `selection.cpp` | current-dive tracking | Single-dive selection only, no signals. |
| `git-access.cpp` | git storage stubs | `is_git_repository()` always false, so save-xml always takes the plain XML path. |
| `platform.cpp` | POSIX wrappers from `core/ios.cpp`, and `readfile` from `core/file.cpp` | Wrappers are verbatim. The data directory comes from `set_data_directory()` (the app passes its container path) instead of `QStandardPaths`. The libzip wrappers (`subsurface_zip_open_readonly`, `subsurface_zip_close`) are not defined: nothing in the subset calls them, because `core/file.cpp` is not compiled and the zipped formats are read by `cpp/bindings/zip-reader.cpp` instead. |
| `qPrefDiveComputer.cpp` | `qPrefDiveComputer::device()` | Always empty. |
| `stats-helpers.cpp` | `formatTripTitle`, `formatDayOfWeek`, `get_*_unit`, `get_gas_string` | What `stats/statsvariables.cpp` takes from upstream's `string-format.cpp` and `qthelper.cpp`. Same symbols. A trip title's date is a fixed `9 Mar 2021` rather than `prefs.date_format` through QLocale. |

## Native dependencies

| Library | iOS | Android | Host (macOS) |
| --- | --- | --- | --- |
| libxml2 | SDK (`libxml2.tbd`, headers under `$(SDKROOT)/usr/include/libxml2`) | **vendored** 2.13.8 | SDK |
| sqlite3 | SDK (`libsqlite3.tbd`) — needed by `import-suunto.cpp` | **vendored** 3.54.0 (amalgamation) | SDK |
| zlib | SDK | NDK (`libz`) | SDK |
| libxslt | **vendored**: `ios/vendor/libxslt.xcframework` + `ios/vendor/include`, built from source 1.1.43 by `ios/vendor/build/build-libxslt.sh` | **vendored** 1.1.43 | SDK (headers and library) |
| libdivecomputer | compiled in | compiled in | compiled in |
| Bluetooth | CoreBluetooth | `android.bluetooth`, API 18+ (permissions per version: `plugin/withBluetoothPermissions.js`) | simulated |
| libzip | not used — see `cpp/bindings/zip-reader.cpp`; neither SDK ships it, and the archive formats only need the container decoded | not used | not used |

On Android the NDK ships none of libxml2, libxslt or SQLite. All three are
cross-built from source by `android/vendor/build/build-deps.sh` (NDK 27.1, the
one React Native pins; API 24) into static archives per ABI under
`android/vendor/<abi>/` (`arm64-v8a`, `x86_64`), with the headers in
`android/vendor/include/`. `android/CMakeLists.txt` compiles the same `cpp/`
tree the podspec does and links them; the JNI entry point is
`android/src/main/cpp/ssrfcore-jni.cpp`.

## Vendored third-party sources

| Path | Upstream | Version | License | Why |
| --- | --- | --- | --- | --- |
| `cpp/third_party/nlohmann/json.hpp` | nlohmann/json | v3.11.3 single-include | MIT | Marshalling for the JSI boundary (`cpp/bindings/`) |

Header-only and reached through `HEADER_SEARCH_PATHS`, deliberately *not* listed
in the podspec's `source_files` — same reasoning as libxslt's headers, see
below. See `cpp/third_party/README.md` for how to reproduce the file.

### libxslt notes

The iOS SDK ships `libxslt.tbd` but no libxslt headers, so the SDK copy is
unusable; building from source also pins the version (1.1.43) instead of
inheriting Apple's 1.1.35. The build script cross-compiles device arm64 and
simulator arm64+x86_64 (a generic simulator build needs both), merges
`libxslt.a` + `libexslt.a` per slice, and emits an xcframework **without**
attached headers — headers attached to an xcframework become public headers of
the pod, which flattens them into `Pods/Headers/Public` and drags `exslt.h`
into the module umbrella. They live in `ios/vendor/include` and are reached
through `HEADER_SEARCH_PATHS` instead.

The slice is linked by explicit path in `OTHER_LDFLAGS` rather than through
`vendored_frameworks`: CocoaPods turns a static-library xcframework into a bare
`-lxslt-combined` with no search path. The flags are set on the *user* target
too, since the app performs the final link, and both keep `$(inherited)`.

## Bindings (`cpp/bindings/`)

The module API, all new code — no upstream file is involved.

| File | Role |
| --- | --- |
| `pictures.h` / `pictures.cpp` | Picture tables, URI validation, linking and promotion |
| `api.h` / `api.cpp` | The single JSI entry point `ssrf::call(method, argsJson)`, the method table, and the reply's envelope |
| `methods.h` | What a row of that table says of a method: name, effect on the log, and function |
| `args.h` / `args.cpp` | Reads the arguments of a call: the one place a type or a range is checked, and an id is turned into its dive |
| `restored.h` | Puts a global of the core back when a call ends |
| `logbook-io.h` / `logbook-io.cpp` | Loading, saving and replacing the logbook |
| `import.h` / `import.cpp` | Merging a file of any supported format, or a download, into the logbook |
| `dive-list.h` / `dive-list.cpp` | Listing the dives, reading one, deleting one |
| `dive-filter.h` / `dive-filter.cpp` | Which dives a `filter` matches, for the list, the statistics and the charts |
| `text-fold.h` / `text-fold.cpp` | Searching in UTF-8 names whatever their case, by the `fold_case()` of `ssrf-qstring.h` that also sorts them |
| `dive-edit.h` / `dive-edit.cpp` | Adding and patching dives |
| `sites.h` / `sites.cpp`, `trips.h` / `trips.cpp`, `merge.h` / `merge.cpp` | Dive sites, trips, and joining dives |
| `profile-plot.h` / `profile-plot.cpp` | The plotted profile, and the hashes that say whether one changed |
| `fnv1a.h` | That hash, which the undo history uses as well |
| `logbook-stats.h` / `logbook-stats.cpp` | `getStatistics` |
| `planner.h` / `planner.cpp`, `nitrox.h` / `nitrox.cpp`, `surface-gf.h` / `surface-gf.cpp` | The planner and the calculators |
| `gradient-factors.h` / `gradient-factors.cpp` | Hands a call's gradient factors to the core |
| `csv-export.h` / `csv-export.cpp` | One dive as CSV, by the core's own writers |
| `share.h` / `share.cpp` | One dive in a file of its own, for another diver to import |
| `configuration.h` / `configuration.cpp` | `configure`: directories, month names, the default cylinder |
| `edit-step.h` / `edit-step.cpp` | What an edit tells the undo history while it runs: the dives it changes and the facts its undo is named by |
| `stats-chart.h` / `stats-chart.cpp` | Configurable statistics, the method itself |
| `stats-config.h` / `stats-config.cpp` | Rebuilds a `StatsState` from the app's configuration, and what it allows next |
| `stats-plot.h` / `stats-plot.cpp` | The data half of `StatsView::plot*` |
| `history.h` / `history.cpp` | Undo and redo: wraps the methods that change the log, and keeps the states before and after each |
| `log-state.h` / `log-state.cpp` | A state of the log, as shared chunks of its XML and the ids of its dives and trips: taking one, and putting one back |
| `marshal.h` / `marshal.cpp` | Core structs → JSON, in raw core units |
| `base64.h` / `base64.cpp` | Base64 decoding: the JSI boundary passes buffers this way, and so does a Suunto DM4 XML export |
| `zip-reader.h` / `zip-reader.cpp` | Read-only ZIP decoding (stored + deflate, over zlib) for `.sde`/`.dld`. Upstream uses libzip in `core/file.cpp`, which ships with neither SDK; the container is all that is needed, and the dive data still goes through the core's parser |
| `download.h`, `gatt-services.h`, `gatt-driver.h`, `dc-detect.h`, their `.cpp`, and `ble-stream.cpp` | See "The download path" above |
| `suunto-xml.h` / `suunto-xml.cpp` | Decodes the `ProfileBlob` / `TemperatureBlob` / `PressureBlob` of a Suunto DM4 XML export into samples. `xslt/SuuntoDM4.xslt` emits those blobs and no core parser reads them - upstream only unpacks them from the *sqlite* DM4 database |

Documented in `cpp/API.md`. Adding a method takes a row of the table in
`api.cpp`, and its reply and function in `src/`; the Objective-C++/Swift glue is method-agnostic. The same goes for
events, through the one `onCoreEvent` channel.

## Runtime resources

`scripts/vendor-core.mjs` also copies `subsurface/xslt/*.{xslt,xsl}` into
`resources/xslt/` (git-ignored, like `cpp/generated`). The podspec ships that
directory as the `SsrfCoreResources` bundle, and `ios/SsrfCoreBridge.mm` points
the core at it once, before the first call. On Android `android/build.gradle`
packages the same directory as APK assets (`assets/xslt`), and
`SsrfCoreModule.kt` copies them into the app's files directory once per process
before pointing the core there - libxslt cannot read out of the APK. The core loads a stylesheet by name
at runtime for every non-SSRF XML format it reads (`get_stylesheet()` in
`cpp/shim/qthelper.cpp`); upstream serves them out of Qt resources.

The copies are patched (`XSLT_PATCHES` in `core-subset.mjs`, applied with `patch -p1`
inside `resources/xslt/`):

| Patch | Stylesheets | Why |
|-------|-------------|-----|
| `xslt-0001-csv-units-per-quantity` | `xml2detailscsv.xslt`, `xml2summarycsv.xslt` | Adds `unitsDepth`, `unitsPressure`, `unitsVolume`, `unitsTemperature`, `unitsWeight`, each defaulting to `$units`, so a CSV can carry feet with bar. With only `units` passed the output is byte for byte upstream's (checked with xsltproc, both stylesheets, both values). The vitest harness reads this patched copy too. |
