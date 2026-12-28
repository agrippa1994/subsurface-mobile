---
name: appdist-release
description: Bump the app version (major, minor or patch), build Subsurface Mobile for iOS and/or Android with `appdist`, and upload the builds to the app-distributor server. Asks which bump and which platforms. Use when the user invokes /appdist-release, or asks to release, ship, distribute or upload a build of this app.
---

<!-- AI-generated (Claude) -->

# Release a build with appdist

Optional arguments, in any order: a bump (`major`, `minor`, `patch`) and platforms
(`ios`, `android`, `all`), e.g. `/appdist-release patch all`.

Run everything from the root of the checkout or worktree you are in. Stop at the first step
that fails and report the error.

## 1. Ask

```sh
git fetch --quiet origin        # so that versions on remote branches count
node scripts/bump-version.mjs   # the current version, and what each bump makes of it
```

Ask with **one** `AskUserQuestion` call holding the two questions below. Leave out a question
the arguments or the user's request already answer; ask nothing if both are answered.

1. Header `Version`, single-select, "Which version should this release get?":
   - `Patch (<patch>)`: "Fixes only. From <current>."
   - `Minor (<minor>)`: "New features. From <current>."
   - `Major (<major>)`: "A break with what came before. From <current>."
2. Header `Platforms`, `multiSelect: true`, "Which platforms should be built and uploaded?":
   - `iOS`: "Signed ad-hoc .ipa."
   - `Android`: "Signed release .apk."

Put the numbers from the script into the labels. `elsewhere` is the highest version on any
other branch or worktree. If a bump does not come out above it, say so in that option's
description ("<elsewhere> already exists on <where>"); with the bump given as an argument,
ask before going on. No platform chosen: stop, change nothing.

## 2. Check, before anything changes

- `appdist` is on the PATH and `~/.config/app-distributor/config.json` exists. If not, the user
  has to run `appdist init`. Never print that file.
- The env file `.env.production.local`, which holds the Android signing settings. It is
  gitignored, so a worktree has none. Take the first that exists, by its absolute path:
  this checkout's, then the main checkout's (the first line of `git worktree list --porcelain`).
  Never print, copy or commit it. If there is none, stop: the APK would be signed with the
  debug keystore, and phones refuse it as an update.
- `subsurface/core/dive.cpp` exists; otherwise run
  `git submodule update --init --recursive`.
- `git status --short`: uncommitted changes go into the build. Tell the user if there are any.

## 3. Bump

```sh
node scripts/bump-version.mjs <patch|minor|major>
```

It sets the version in `package.json` and `app.config.ts`, and raises Android's
`versionCode` above that of every branch and worktree. Do this once per release: to repeat a failed build, go on from step 4.

## 4. Generate the native projects

`ios/` and `android/` are generated and gitignored. Always again, since the version is
written into them:

```sh
bunx expo prebuild --clean                      # both
bunx expo prebuild --clean --platform ios       # or android
```

## 5. Build and upload

Release notes: a few short lines on what users notice, from the commits since the last version
bump (`git log`). No names, no email addresses.

Build each platform with a command of its own, in the background and at the same time, so that
one failing does not hold up the other. iOS takes longer. Do not use `appdist build all`.

```sh
appdist build ios     --env-file <env file> --notes="<notes>" > <log> 2>&1; echo "exit $?"
appdist build android --env-file <env file> --notes="<notes>" > <log> 2>&1; echo "exit $?"
```

`--notes=` with the equals sign: `-n` refuses notes that start with a dash, as a list does.

A build has gone out only if the command exits 0 **and** its log says `Uploaded ...` with the
new version. For Android the log must not contain `signed with the debug keystore`.

Xcode's `Failed to load credentials ... missing Xcode-Token` is harmless while the saved
ad-hoc profile covers the app. If signing does fail, the user has to sign in again in Xcode,
Settings, Accounts. `error: the following command failed with exit code 0 but produced no
further output` is harmless too.

If one fails, repeat that platform alone with `--verbose`, fix the cause, and try again. If
only the upload failed, do not build again:
`appdist upload <file> --notes="<notes>"`, with the path from the `Built ...` line.

## 6. Finish

- Leave the version bump uncommitted, unless the user asked for a commit.
- In a worktree, remove what was generated. Not in the main checkout, which may be in use.

  ```sh
  rm -rf ios android
  find modules -type d \( -path 'modules/*/android/.cxx' -o -path 'modules/*/android/build' \) -prune -exec rm -rf {} +
  ```

- Report the version before and after, and per platform: uploaded or not, and the link the
  upload printed.
