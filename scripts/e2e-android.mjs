// AI-generated (Claude)
// Runs the Maestro flows in tests/e2e against a release build of the app on Android.
//
//   npm run e2e:android                      build, then run every flow
//   npm run e2e:android -- --skip-build      run against the last build
//   npm run e2e:android -- sites planner     run only these flows
//
// Every flow starts from cleared app data. The emulator is therefore this script's own,
// created when missing and told from others by its port and its name; it never touches
// another one, where a developer's logbook may live. It is shut down at the end.
//
// The tags of a flow are explained in e2e-ios.mjs.

import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { arch, homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { INCOMING, ROOT, finish, flows, maestro, seed, skipBuild } from './e2e.mjs';

const SDK = process.env.ANDROID_HOME ?? join(homedir(), 'Library/Android/sdk');
const ABI = arch() === 'arm64' ? 'arm64-v8a' : 'x86_64';
// Not a Play Store image: only the others let adb act as root, which seeding needs.
const IMAGE = `system-images;android-36;google_apis;${ABI}`;
const AVD = 'Subsurface_E2E';
const PORT = 5580;
const DEVICE = `emulator-${PORT}`;
const OUTPUT = join(ROOT, 'android/build/e2e');
const RESULTS = join(OUTPUT, 'results');
const APK = join(ROOT, 'android/app/build/outputs/apk/release/app-release.apk');
const APP_ID = 'codes.mani.subsurfacereact';
const DATA = `/data/data/${APP_ID}`;

const adb = (...rest) =>
  execFileSync(join(SDK, 'platform-tools/adb'), ['-s', DEVICE, ...rest], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 1 << 28,
  }).trim();
const shell = (command) => adb('shell', command);

function build() {
  const env = { ...process.env, ANDROID_HOME: SDK };
  execFileSync('npx', ['expo', 'prebuild', '--platform', 'android'], { cwd: ROOT, stdio: 'inherit' });
  execFileSync('./gradlew', [':app:assembleRelease', `-PreactNativeArchitectures=${ABI}`, '-q'], {
    cwd: join(ROOT, 'android'),
    stdio: 'inherit',
    env,
  });
}

function avdName() {
  try {
    return adb('emu', 'avd', 'name').split(/\r?\n/)[0];
  } catch {
    return undefined; // Nothing on that port.
  }
}

function createAvd() {
  const emulator = join(SDK, 'emulator/emulator');
  if (execFileSync(emulator, ['-list-avds'], { encoding: 'utf8' }).split(/\r?\n/).includes(AVD)) {
    return;
  }
  if (!existsSync(join(SDK, ...IMAGE.split(';')))) {
    throw new Error(`Missing system image. Install it with: sdkmanager "${IMAGE}"`);
  }
  execFileSync(
    join(SDK, 'cmdline-tools/latest/bin/avdmanager'),
    ['create', 'avd', '-n', AVD, '-k', IMAGE, '-d', 'pixel_9_pro'],
    { input: 'no\n', stdio: ['pipe', 'ignore', 'inherit'] },
  );
  const home = process.env.ANDROID_AVD_HOME ?? join(homedir(), '.android/avd');
  appendFileSync(join(home, `${AVD}.avd/config.ini`), 'hw.ramSize=2048\nhw.keyboard=yes\n');
}

async function until(what, ready) {
  for (let tries = 0; tries < 120; tries++) {
    try {
      if (ready()) return;
    } catch {
      // Not there yet.
    }
    await sleep(1000);
  }
  throw new Error(`Gave up waiting for ${what}`);
}

const booted = () =>
  shell('getprop sys.boot_completed') === '1' && shell('getprop init.svc.bootanim') === 'stopped';

/** This script's own emulator, booted, in the language and formats the flows read. */
async function bootEmulator() {
  const running = avdName();
  if (running !== undefined && running !== AVD) {
    throw new Error(`${DEVICE} is ${running}, not ${AVD}: leaving it alone`);
  }
  if (running === undefined) {
    createAvd();
    spawn(
      join(SDK, 'emulator/emulator'),
      ['-avd', AVD, '-port', String(PORT), '-no-window', '-no-audio', '-no-snapshot'],
      { detached: true, stdio: 'ignore' },
    ).unref();
  }
  await until('the emulator', () => booted() && avdName() === AVD);
  adb('root');
  await until('adb', () => shell('id -u') === '0');
  if (shell('getprop persist.sys.locale') !== 'en-GB') {
    shell('setprop persist.sys.locale en-GB; stop; start');
    await sleep(5000);
    await until('the restart', booted);
  }
  for (const scale of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) {
    shell(`settings put global ${scale} 0`);
  }
  // "System UI isn't responding", which a busy Mac brings about at boot, would cover the app
  // for the whole run. The app crashing still fails a flow: its screens are gone.
  shell('settings put global hide_error_dialogs 1');
  shell('am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS');
  // The keyboard's introduction covers the first field that is typed into.
  shell('settings put secure show_ime_with_hard_keyboard 0');
}

/** A `content://` URL for a fixture, as a file manager would hand it over. */
function shareFixture({ fixture, name }) {
  shell('mkdir -p /sdcard/Download');
  adb('push', fixture, `/sdcard/Download/${name}`);
  shell('content call --uri content://media --method scan_volume --arg external_primary');
  const found = shell(
    `content query --uri content://media/external/file --projection _id --where "_display_name='${name}'"`,
  );
  const [, id] = /_id=(\d+)/.exec(found) ?? [];
  if (!id) throw new Error(`${name} is not in the media store: ${found}`);
  return `content://media/external/file/${id}`;
}

async function runFlow({ name, tags }, incoming) {
  shell(`pm clear ${APP_ID}`);
  // A file manager lends the app the right to read what it opens. Maestro cannot, so the
  // files are the app's own, which clearing its data undoes.
  for (const uri of Object.values(incoming)) {
    shell(`content update --uri ${uri} --bind owner_package_name:s:${APP_ID}`);
  }
  const logbook = seed(tags);
  if (logbook !== undefined) {
    const file = join(OUTPUT, 'logbook.ssrf');
    writeFileSync(file, logbook);
    // As on iOS: where the logbook used to be, for the first launch to take over.
    const owner = shell(`stat -c %u ${DATA}`);
    shell(`mkdir -p ${DATA}/files`);
    adb('push', file, `${DATA}/files/logbook.ssrf`);
    shell(`chown -R ${owner}:${owner} ${DATA}/files; restorecon -R ${DATA}/files`);
  }
  adb('logcat', '-b', 'all', '-c');
  const passed = await maestro({ device: DEVICE, name, env: { APP_ID, ...incoming }, results: RESULTS });
  if (!passed) {
    // Says whether the app crashed, which its screenshots cannot.
    const log = join(RESULTS, name, 'device.log');
    writeFileSync(log, adb('logcat', '-b', 'main,system,crash,events', '-d'));
    console.log(`Device log: ${log}`);
  }
  return passed;
}

const queue = flows('android');
if (!skipBuild) {
  build();
}
mkdirSync(OUTPUT, { recursive: true });
let failures = 0;
await bootEmulator();
try {
  adb('install', '-r', APK);
  const incoming = Object.fromEntries(
    INCOMING.map((file) => [file.variable, shareFixture(file)]),
  );
  for (const flow of queue) {
    if (!(await runFlow(flow, incoming))) failures++;
  }
} finally {
  if (!process.argv.includes('--keep')) adb('emu', 'kill');
}
finish(failures);
