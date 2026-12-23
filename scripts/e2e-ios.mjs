// AI-generated (Claude)
// Runs the Maestro flows in tests/e2e against a Release build of the app.
//
//   npm run e2e:ios                      build, then run every flow
//   npm run e2e:ios -- --skip-build      run against the last build
//   npm run e2e:ios -- sites planner     run only these flows
//   npm run e2e:ios -- --build-only      build, and run nothing
//
// E2E_WORKERS is how many simulators run at once (2), E2E_RETRIES how many more tries a
// failed flow gets (0), E2E_DEVICE_TYPE the simulator to create.
//
// Every flow starts from a fresh install, which wipes the app's data. The
// simulators are therefore this script's own, found by name and created when
// missing; it never touches another one, where a developer's logbook may live.
//
// A flow says what it needs in its `tags`: `seed` starts it with
// tests/e2e/fixtures/logbook.ssrf as the logbook, `seed-long` with 60 trips, otherwise
// the log is empty. `ios` or `android` keeps it to that platform.

import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

import { IMPORT_FIXTURE, ROOT, finish, flows, maestro, run, seed, skipBuild } from './e2e.mjs';

const DERIVED = join(ROOT, 'ios/build/e2e');
const RESULTS = join(DERIVED, 'results');
const APP = join(DERIVED, 'Build/Products/Release-iphonesimulator/Subsurface.app');
const APP_ID = 'codes.mani.subsurface-react';
const DEVICE_TYPE = process.env.E2E_DEVICE_TYPE ?? 'iPhone 18 Pro';
const WORKERS = Number(process.env.E2E_WORKERS ?? 2);
const RETRIES = Number(process.env.E2E_RETRIES ?? 0);

const simctl = (...rest) => execFileSync('xcrun', ['simctl', ...rest], { encoding: 'utf8' });

function build() {
  const options = { cwd: ROOT, stdio: 'inherit' };
  // Every time, not only without ios/: a native source file that was added or
  // removed is only picked up by the pod install this ends with.
  execFileSync('npx', ['expo', 'prebuild', '--platform', 'ios'], options);
  execFileSync(
    'xcodebuild',
    [
      ...['-workspace', 'ios/Subsurface.xcworkspace', '-scheme', 'Subsurface'],
      ...['-configuration', 'Release', '-sdk', 'iphonesimulator'],
      ...['-destination', 'generic/platform=iOS Simulator', '-derivedDataPath', DERIVED],
      ...['ARCHS=arm64', 'CODE_SIGN_IDENTITY=-', 'COMPILER_INDEX_STORE_ENABLE=NO', '-quiet'],
    ],
    options,
  );
}

/**
 * A new simulator keeps the Mac busy for minutes after its first boot. On a GitHub runner
 * Maestro could not start its driver in that time, and the first flow failed.
 */
async function settle() {
  const started = Date.now();
  const minutes = () => (Date.now() - started) / 60_000;
  // The load is an average over the last minute, so it says nothing before that.
  do {
    await sleep(15_000);
  } while (minutes() < 1 || (loadavg()[0] > availableParallelism() && minutes() < 10));
  const load = loadavg()[0].toFixed(1);
  console.log(`New simulator: waited ${minutes().toFixed(1)} min, the load is ${load}`);
}

/** This script's own simulator, booted. */
async function simulator(worker) {
  const name = `Subsurface E2E ${worker + 1}`;
  const devices = Object.values(JSON.parse(simctl('list', 'devices', 'available', '-j')).devices);
  const known = devices.flat().find((device) => device.name === name);
  if (known) {
    simctl('bootstatus', known.udid, '-b');
    return known.udid;
  }
  const udid = simctl('create', name, DEVICE_TYPE).trim();
  simctl('bootstatus', udid, '-b');
  // A new simulator copies the Mac's language, and the flows read English. Read at boot.
  simctl('spawn', udid, 'defaults', 'write', '-g', 'AppleLanguages', '-array', 'en-GB');
  simctl('spawn', udid, 'defaults', 'write', '-g', 'AppleLocale', 'en_GB');
  simctl('shutdown', udid);
  simctl('bootstatus', udid, '-b');
  await settle();
  return udid;
}

async function runFlow(udid, { name, tags }) {
  await run('xcrun', ['simctl', 'uninstall', udid, APP_ID]);
  await run('xcrun', ['simctl', 'install', udid, APP]);
  const container = simctl('get_app_container', udid, APP_ID, 'data').trim();
  const documents = join(container, 'Documents');
  mkdirSync(documents, { recursive: true });
  const logbook = seed(tags);
  if (logbook !== undefined) {
    // Where the app kept its logbook before it had a folder of its own; the first
    // launch takes it over (see ensureLogbook in src/lib/logbook-file.ts).
    writeFileSync(join(documents, 'logbook.ssrf'), logbook);
  }
  // A name that has to be escaped in a URL, as a diver's own file can have.
  const incoming = join(container, 'tmp', 'import #1.ssrf');
  mkdirSync(join(container, 'tmp'), { recursive: true });
  copyFileSync(IMPORT_FIXTURE, incoming);
  const env = { APP_ID, IMPORT: pathToFileURL(incoming).href };
  return maestro({ device: udid, name, env, results: RESULTS });
}

if (!skipBuild) {
  build();
}
if (process.argv.includes('--build-only')) {
  process.exit(0);
}
const queue = flows('ios');
let failures = 0;
const flaky = [];
await Promise.all(
  Array.from({ length: Math.min(WORKERS, queue.length) }, async (_, worker) => {
    const udid = await simulator(worker);
    for (let flow = queue.shift(); flow !== undefined; flow = queue.shift()) {
      let passed = await runFlow(udid, flow);
      for (let retry = 0; !passed && retry < RETRIES; retry++) {
        passed = await runFlow(udid, flow);
        if (passed) flaky.push(flow.name);
      }
      if (!passed) failures++;
    }
  }),
);
if (flaky.length > 0) {
  // On GitHub, the prefix makes it a warning on the run.
  const prefix = process.env.GITHUB_ACTIONS ? '::warning title=Flaky e2e flows::' : '';
  console.log(`${prefix}Passed only on another try: ${flaky.join(', ')}`);
}
finish(failures);
