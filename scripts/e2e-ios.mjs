// AI-generated (Claude)
// Runs the Maestro flows in tests/e2e against a Release build of the app.
//
//   npm run e2e:ios                      build, then run every flow
//   npm run e2e:ios -- --skip-build      run against the last build
//   npm run e2e:ios -- sites planner     run only these flows
//
// Every flow starts from a fresh install, which wipes the app's data. The
// simulators are therefore this script's own, found by name and created when
// missing; it never touches another one, where a developer's logbook may live.
//
// A flow says what it needs in its `tags`: `seed` starts it with
// tests/e2e/fixtures/logbook.ssrf as the logbook, otherwise the log is empty;
// `android` alone keeps it out of this run.

import { execFile, execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FLOWS = join(ROOT, 'tests/e2e');
const FIXTURES = join(FLOWS, 'fixtures');
const DERIVED = join(ROOT, 'ios/build/e2e');
const RESULTS = join(DERIVED, 'results');
const APP = join(DERIVED, 'Build/Products/Release-iphonesimulator/Subsurface.app');
const APP_ID = 'codes.mani.subsurface-react';
const DEVICE_TYPE = process.env.E2E_DEVICE_TYPE ?? 'iPhone 18 Pro';
const WORKERS = Number(process.env.E2E_WORKERS ?? 2);

const args = process.argv.slice(2);
const skipBuild = args.includes('--skip-build');
const wanted = args.filter((arg) => !arg.startsWith('--')).map((arg) => basename(arg, '.yaml'));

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

/** This script's own simulator, booted. */
function simulator(worker) {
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
  return udid;
}

function flows() {
  const all = readdirSync(FLOWS)
    .filter((file) => file.endsWith('.yaml'))
    .map((file) => {
      const [, list = ''] = /^tags: \[(.*)\]$/m.exec(readFileSync(join(FLOWS, file), 'utf8')) ?? [];
      return { name: basename(file, '.yaml'), tags: list.split(',').map((tag) => tag.trim()) };
    })
    .filter(({ tags }) => !tags.includes('android'));
  const unknown = wanted.filter((name) => !all.some((flow) => flow.name === name));
  if (unknown.length > 0) {
    throw new Error(`No such iOS flow: ${unknown.join(', ')}`);
  }
  return wanted.length > 0 ? all.filter(({ name }) => wanted.includes(name)) : all;
}

async function runFlow(udid, { name, tags }) {
  await run('xcrun', ['simctl', 'uninstall', udid, APP_ID]);
  await run('xcrun', ['simctl', 'install', udid, APP]);
  const container = simctl('get_app_container', udid, APP_ID, 'data').trim();
  const documents = join(container, 'Documents');
  mkdirSync(documents, { recursive: true });
  if (tags.includes('seed')) {
    // Where the app kept its logbook before it had a folder of its own; the first
    // launch takes it over (see ensureLogbook in src/lib/logbook-file.ts).
    copyFileSync(join(FIXTURES, 'logbook.ssrf'), join(documents, 'logbook.ssrf'));
  }
  // A name that has to be escaped in a URL, as a diver's own file can have.
  const incoming = join(container, 'tmp', 'import #1.ssrf');
  mkdirSync(join(container, 'tmp'), { recursive: true });
  copyFileSync(join(FIXTURES, 'import.ssrf'), incoming);

  const started = Date.now();
  const output = join(RESULTS, name);
  const outcome = await run(
    'maestro',
    [
      ...['--device', udid, 'test', '--env', `APP_ID=${APP_ID}`, '--env', `IMPORT=${pathToFileURL(incoming)}`],
      ...['--test-output-dir', output, join(FLOWS, `${name}.yaml`)],
    ],
    { maxBuffer: 1 << 26 },
  ).then(
    () => null,
    (error) => `${error.stdout ?? ''}${error.stderr ?? error.message}`,
  );
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`${outcome === null ? 'pass' : 'FAIL'}  ${name}  ${seconds} s`);
  if (outcome !== null) {
    const failed = outcome.split('\n').filter((line) => !/COMPLETED|SKIPPED|^\s*$/.test(line));
    console.log(`${failed.join('\n')}\nScreenshots and logs: ${output}`);
  }
  return outcome === null;
}

if (!skipBuild) {
  build();
}
const queue = flows();
let failures = 0;
await Promise.all(
  Array.from({ length: Math.min(WORKERS, queue.length) }, async (_, worker) => {
    const udid = simulator(worker);
    for (let flow = queue.shift(); flow !== undefined; flow = queue.shift()) {
      if (!(await runFlow(udid, flow))) failures++;
    }
  }),
);
console.log(failures === 0 ? 'All flows passed.' : `${failures} flow(s) failed.`);
process.exitCode = failures === 0 ? 0 : 1;
