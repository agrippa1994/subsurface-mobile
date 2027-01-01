---
name: update-subsurface
description: Bump the read-only `subsurface/` git submodule to the latest upstream commit, carry upstream's changes over into the TypeScript port of the core, verify tests and the iOS and Android builds, update the recorded pins, and report what changed upstream. Use when asked to update, bump, refresh or fetch the latest Subsurface / core / submodule.
---

<!-- AI-generated (Claude) -->

# Update the Subsurface core submodule

`subsurface/` is read-only. **Never edit anything under it.** Its C++ core is not compiled:
`modules/ssrf-core/src/core` is a TypeScript port of it, file by file. So a bump means reading what
changed in the files that are ported, and carrying it over. libdivecomputer is compiled from the
submodule, and the stylesheets in `xslt/` are generated from it.

Background reading: `modules/ssrf-core/PORT.md` (pins, the mapping of files, deliberate
differences).

## 1. Fetch and move the pin

```sh
OLD=$(git -C subsurface rev-parse HEAD)
git -C subsurface fetch origin
git -C subsurface checkout origin/master
git -C subsurface submodule update --init --recursive   # libdivecomputer
NEW=$(git -C subsurface rev-parse HEAD)
bash -c 'cd subsurface && scripts/get-version.sh 3'     # core version, e.g. 6.0.5741
```

Do not run `git checkout` inside `subsurface/` while an Xcode build is running: it compiles
libdivecomputer from there.

## 2. Scope the upstream change

```sh
git -C subsurface log --oneline --no-merges $OLD..$NEW | wc -l
git -C subsurface diff --stat $OLD $NEW -- core stats/statsvariables.cpp stats/statsstate.cpp libdivecomputer xslt tests dives
```

`core/foo-bar.cpp` matters if `modules/ssrf-core/src/core/foo-bar.ts` exists. For each of those that
changed, `git -C subsurface log --format='%h %s' $OLD..$NEW -- <file>` gives the commits to report.

## 3. Carry it over

1. Upstream's tests first: what changed in `subsurface/tests/test*.cpp` goes into the file of
   `tests/core/` that ports it, with upstream's expectations. Watch them fail.
2. Then the code, function by function from the diff. Skip what is Qt, desktop or git storage. If
   upstream fixed something PORT.md lists as our difference, delete that row.
3. `node modules/ssrf-core/scripts/build-stylesheets.mjs` if `xslt/` changed. A patch that no longer
   applies fails it: regenerate `modules/ssrf-core/patches/xslt-0001`.
4. libdivecomputer: `modules/ssrf-core/scripts/build-dc-host.sh`. A new parser field or sample type
   goes through `dc/dive-json.cpp` and `src/core/libdivecomputer.ts`.

`tests/core/fixtures/native-parity.json` holds what the C++ core of an older pin made of the corpus.
An upstream change of behaviour changes hashes in it: say in the commit which files and why, and
replace only those.

## 4. Verify

All of these must pass:

```sh
npm test                    # vitest
modules/ssrf-core/scripts/build-dc-host.sh --asan   # then the download tests, see README
npm run typecheck
```

Then the native iOS build (ios/ is git-ignored and regenerated):

```sh
CI=1 npx expo prebuild --platform ios   # also runs pod install
cd ios && xcodebuild -workspace Subsurface.xcworkspace -scheme Subsurface \
  -configuration Debug -sdk iphoneos -destination 'generic/platform=iOS' \
  -derivedDataPath build/dd CODE_SIGNING_ALLOWED=NO build
```

Expect `** BUILD SUCCEEDED **`. Takes several minutes; run it in the
background. Golden tests may change because upstream changed parse/save
behaviour - compare against upstream's own `subsurface/tests/` reference
updates before touching an expectation, and never loosen a test just to pass.

## 5. Record the new pin

Replace the old short SHA and core version everywhere they are echoed:

```sh
grep -rn "<old-sha9>\|<old-version>" --exclude-dir=node_modules --exclude-dir=subsurface \
  --exclude-dir=ios --exclude=subsurface.xml .
```

That is `modules/ssrf-core/PORT.md` (Pins table: submodule SHA +
subject, core version, libdivecomputer SHA), `docs/device-acceptance.md`,
`docs/interop-check.md`, `src/models/about.ts`, `src/models/about.test.ts`.
Re-run `npm test` after.

## 6. Commit and report

One commit, in the style of earlier bumps (`git log --oneline -- subsurface`):
subject `Update subsurface submodule to <sha9>`, body listing the upstream
commit count, the notable themes, every change to the port and why, and the
verification that was run.

Report to the user:

- old -> new SHA, core version, libdivecomputer SHA, commit count
- upstream changes that reach the port (per file, with
  commit subjects), called out separately from desktop/mobile-Qt/CI noise
- what had to change here (the port, `dc/`, the stylesheets) and why
- verification results, including anything skipped or failing and whether it
  predates the bump
