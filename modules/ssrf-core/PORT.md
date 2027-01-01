# The core: a TypeScript port of Subsurface's

What of Subsurface's C++ core the app has, where it is, and how far it differs. Keep this file
accurate: a bump of the submodule starts here (see `.agents/skills/update-subsurface`).

## Pins

| Component | Pin |
| --- | --- |
| `subsurface/` submodule | `e6ebf3c5e` ("stats: Exclude rounding padding from high-DPI label textures") |
| Core version string | `6.0.5873` (from `subsurface/scripts/get-version.sh`) |
| `subsurface/libdivecomputer` submodule | `66c395283` - 0.10.0-devel-Subsurface-NG |

The submodule is not compiled, but for libdivecomputer. It is the reference the port is read
against, the source of the stylesheets, and the test data (`subsurface/dives`).

## What is native

Only what talks to a dive computer, in `dc/`: libdivecomputer, the Bluetooth stream under it, and
a thin layer that hands each dive to TypeScript as plain JSON (`dc/dive-json.h`) and waits to
hear whether to go on. `scripts/vendor-libdc.mjs` copies libdivecomputer into `dc/generated/`.
Git (`modules/git-sync`), Apple Health and the photo library are modules of their own.

## Where things are

`src/core/` has the core, one file per C++ file, under the same name: `core/deco.cpp` is
`src/core/deco.ts`, and `get_surface_pressure()` is `getSurfacePressure()`. A method has its object
as the first argument.

| C++ | TypeScript |
| --- | --- |
| The structs of `dive.h`, `divelog.h`, ... | `model.ts`, `samples.ts` (columns, not structs) |
| `core/*.cpp` | `src/core/*.ts` |
| `stats/statsvariables.cpp`, `statsstate.cpp` | `src/core/stats/` |
| libxml2, libxslt | `src/core/xml/`. Runs the stylesheets of `subsurface/xslt` unchanged, but for `patches/xslt-0001`; `scripts/build-stylesheets.mjs` puts them into `stylesheets.generated.ts` |
| SQLite (Suunto DM4, DM5) | `src/core/sqlite.ts`, which only reads |
| The app's own bindings | `src/core/api/`, see [API.md](API.md) |
| `core/libdivecomputer.cpp` | `src/core/libdivecomputer.ts`, over `dc/` |

## Where it differs on purpose

Each was a bug of the C++ or has no effect on a result. Worth reporting upstream are those
marked with a *.

- Import looks for a dive in the whole log, not in one trip (was patch 0014) *.
- `wait_until()` in the planner counts its two days from the stop (was patch 0010) *.
- The stylesheet of Suunto DM4 XML is found by its namespace declaration (was patch 0006) *.
- Suunto JSON without the FIT file beside it: a gas that only the FIT file has comes in as air.
- Dates from 2030 on are read. `utc_mktime()` gives 0 for them *.
- Dives merged into one keep the samples of a computer that only the first has *.
- Numbers that overflow an `int` in C++ do not: SAC times time in the statistics, depth times time
  in mean depths and the planner's ascent rates *. An absurd CNS is -1.
- Out of bounds reads and writes of the C++ for broken input have a defined result: a cylinder or
  sensor that does not exist, a profile blob that is too short, an unknown dive mode *.
- Tags are saved in the order of their names, where C++ sorts by address *.
- The tissues after each dive are kept between calls (`tissue-cache.ts`), and the time to the next
  stop is searched by halves. Same results.
- The last digits of a float can differ: clang joins a multiplication and an addition on arm64.

## Tests

- `tests/core/` has the upstream tests of what was ported, case by case. What of a file was left
  out is listed at its top.
- `tests/core/native-parity.test.ts` compares the whole upstream corpus with what the C++ core
  made of it. Recorded at commit `088f9dd`, the last with that core.
- `tests/*.test.ts` drive the API as the app does.
