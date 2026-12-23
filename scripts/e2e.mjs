// AI-generated (Claude)
// What the e2e runs of both platforms share: which flows to run, the logbooks they start
// from, and one run of a flow. See e2e-ios.mjs and e2e-android.mjs.

import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const run = promisify(execFile);
export const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FLOWS = join(ROOT, 'tests/e2e');
const FIXTURES = join(FLOWS, 'fixtures');
/** The files another app hands over: the variable of the flows, the fixture, its name there. */
export const INCOMING = [
  // A name that has to be escaped in a URL, as a diver's own file can have.
  { variable: 'IMPORT', fixture: join(FIXTURES, 'import.ssrf'), name: 'import #1.ssrf' },
  { variable: 'SHARED', fixture: join(FIXTURES, 'shared-dive.ssrf'), name: 'dive-2025-07-22.ssrf' },
];

const args = process.argv.slice(2);
export const skipBuild = args.includes('--skip-build');
const wanted = args.filter((arg) => !arg.startsWith('--')).map((arg) => basename(arg, '.yaml'));

const PLATFORMS = ['ios', 'android'];

/** The flows asked for, or all. One tagged with a platform runs only there. */
export function flows(platform) {
  const all = readdirSync(FLOWS)
    .filter((file) => file.endsWith('.yaml'))
    .map((file) => {
      const [, list = ''] = /^tags: \[(.*)\]$/m.exec(readFileSync(join(FLOWS, file), 'utf8')) ?? [];
      return { name: basename(file, '.yaml'), tags: list.split(',').map((tag) => tag.trim()) };
    })
    .filter(
      ({ tags }) => tags.includes(platform) || !PLATFORMS.some((other) => tags.includes(other)),
    );
  const unknown = wanted.filter((name) => !all.some((flow) => flow.name === name));
  if (unknown.length > 0) {
    throw new Error(`No such ${platform} flow: ${unknown.join(', ')}`);
  }
  return wanted.length > 0 ? all.filter(({ name }) => wanted.includes(name)) : all;
}

/** 60 trips of three dives, a trip a week: far more than the list mounts at first. */
function longLog() {
  const trips = Array.from({ length: 60 }, (_, trip) => {
    const date = new Date(Date.UTC(2024, 0, 1 + trip * 7)).toISOString().slice(0, 10);
    const dives = [0, 1, 2].map(
      (dive) =>
        `<dive number='${trip * 3 + dive + 1}' date='${date}' time='${9 + dive * 3}:00:00' duration='40:00 min'>` +
        `<divecomputer model='E2E Computer'><depth max='18.0 m' mean='11.0 m' /></divecomputer></dive>`,
    );
    return `<trip date='${date}' time='9:00:00' location='Trip ${trip}'>\n${dives.join('\n')}\n</trip>`;
  });
  return `<divelog program='subsurface' version='3'>\n<dives>\n${trips.join('\n')}\n</dives>\n</divelog>\n`;
}

/** The logbook a flow starts with, by its tags. Undefined for an empty one. */
export function seed(tags) {
  if (tags.includes('seed')) {
    return readFileSync(join(FIXTURES, 'logbook.ssrf'), 'utf8');
  }
  return tags.includes('seed-long') ? longLog() : undefined;
}

/** Runs one flow on a device that is ready for it, and says how it went. */
export async function maestro({ device, name, env, results }) {
  const started = Date.now();
  const output = join(results, name);
  const outcome = await run(
    'maestro',
    [
      ...['--device', device, 'test'],
      ...Object.entries(env).flatMap(([key, value]) => ['--env', `${key}=${value}`]),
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

export function finish(failures) {
  console.log(failures === 0 ? 'All flows passed.' : `${failures} flow(s) failed.`);
  process.exitCode = failures === 0 ? 0 : 1;
}
