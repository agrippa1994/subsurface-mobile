// AI-generated (Claude)
// Importing a logbook into one that has its dives already, which is what the git sync
// does when both sides changed (src/lib/git/sync.ts). No dive may come in twice, and
// none may change trips. See patches/0014 of modules/ssrf-core.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { tempDir } from './harness/fixtures';
import { SsrfHost } from './harness/ssrf-host';

const COMPUTER = "model='Test Computer' deviceid='0000abcd'";
const MANUAL = "model='manually added dive'";

type TestDive = {
  number: number;
  date: string;
  time: string;
  computers?: string[];
  notes?: string;
  depth?: number;
};

function diveXml({ number, date, time, computers = [COMPUTER], notes = '', depth = 12 }: TestDive) {
  const profile = computers
    .map(
      (computer) => `<divecomputer ${computer}>
  <depth max='${depth}.0 m' mean='8.0 m' />
  <sample time='0:00 min' depth='0.0 m' />
  <sample time='5:00 min' depth='${depth}.0 m' />
  <sample time='35:00 min' depth='${depth}.0 m' />
  <sample time='40:00 min' depth='0.0 m' />
</divecomputer>`,
    )
    .join('\n');
  return `<dive number='${number}' date='${date}' time='${time}' duration='40:00 min'>
<notes>${notes}</notes>
${profile}
</dive>`;
}

/** A logbook with a trip for each group of dives. */
function logXml(trips: TestDive[][]) {
  const body = trips.map(
    (dives, i) =>
      `<trip date='${dives[0].date}' time='${dives[0].time}' location='Trip ${i + 1}'>
${dives.map(diveXml).join('\n')}
</trip>`,
  );
  return `<divelog program='subsurface' version='3'>\n<dives>\n${body.join('\n')}\n</dives>\n</divelog>\n`;
}

/** Trips a day apart: closer than the three days within which the core says they overlap. */
const DAYS: TestDive[][] = [
  [
    { number: 1, date: '2026-07-04', time: '10:00:00' },
    { number: 2, date: '2026-07-04', time: '14:00:00' },
  ],
  [{ number: 3, date: '2026-07-05', time: '10:00:00' }],
  [
    { number: 4, date: '2026-07-06', time: '10:00:00', computers: [MANUAL] },
    { number: 5, date: '2026-07-06', time: '14:00:00' },
  ],
];

const hosts: SsrfHost[] = [];
const dir = tempDir('ssrf-same-log-');

afterEach(async () => {
  await Promise.all(hosts.splice(0).map((host) => host.close()));
});

function write(name: string, trips: TestDive[][]) {
  const path = join(dir, name);
  writeFileSync(path, logXml(trips));
  return path;
}

async function importInto(ours: TestDive[][], theirs: TestDive[][]) {
  const host = new SsrfHost();
  hosts.push(host);
  await host.loadFromXML(write('ours.ssrf', ours));
  const before = join(dir, 'before.ssrf');
  const after = join(dir, 'after.ssrf');
  await host.saveToXML(before);
  const result = await host.importFile(write('theirs.ssrf', theirs));
  await host.saveToXML(after);
  const dives = await host.listDives();
  const trips = (await host.listTrips()).map((trip) => ({
    location: trip.location,
    numbers: dives
      .filter((dive) => dive.tripId === trip.id)
      .map((dive) => dive.number)
      .sort((a, b) => a - b),
  }));
  trips.sort((a, b) => a.location.localeCompare(b.location));
  return { host, result, dives, trips, before, after };
}

const SHAPE = [
  { location: 'Trip 1', numbers: [1, 2] },
  { location: 'Trip 2', numbers: [3] },
  { location: 'Trip 3', numbers: [4, 5] },
];

const edited = (number: number, change: Partial<TestDive>) =>
  DAYS.map((trip) => trip.map((dive) => (dive.number === number ? { ...dive, ...change } : dive)));

describe('importing a logbook into itself', () => {
  it('adds nothing and leaves the file as it was', async () => {
    const { result, trips, before, after } = await importInto(DAYS, DAYS);
    expect(result).toMatchObject({ added: 0, merged: 5, dives: 5 });
    expect(trips).toEqual(SHAPE);
    expect(readFileSync(after, 'utf8')).toBe(readFileSync(before, 'utf8'));
  });

  it('keeps a second dive computer that looks like the first', async () => {
    const log = [[{ ...DAYS[0][0], computers: [COMPUTER, COMPUTER] }]];
    const { before, after } = await importInto(log, log);
    const text = readFileSync(after, 'utf8');
    expect(text).toBe(readFileSync(before, 'utf8'));
    expect(text.match(/<divecomputer /g)).toHaveLength(2);
  });
});

describe('importing a logbook that moved on', () => {
  it.each([
    ['downloaded', 3],
    ['manually added', 4],
  ])('merges an edited %s dive in its own trip', async (_kind, number) => {
    const { host, result, dives, trips, after } = await importInto(
      DAYS,
      edited(number, { notes: 'New' }),
    );
    expect(result).toMatchObject({ added: 0, dives: 5 });
    expect(trips).toEqual(SHAPE);
    const dive = await host.getDive(dives.find((d) => d.number === number)!.id);
    expect(dive.notes).toBe('New');
    expect(readFileSync(after, 'utf8').match(/<divecomputer /g)).toHaveLength(5);
  });

  it('puts a new dive into the trip that has its other dives', async () => {
    const theirs = [
      DAYS[0],
      [...DAYS[1], { number: 6, date: '2026-07-05', time: '15:00:00' }],
      DAYS[2],
    ];
    const { result, trips } = await importInto(DAYS, theirs);
    expect(result).toMatchObject({ added: 1, dives: 6 });
    expect(trips).toEqual([SHAPE[0], { location: 'Trip 2', numbers: [3, 6] }, SHAPE[2]]);
  });

  it('does not bring in the duplicates an earlier version left on the server', async () => {
    const { result, trips } = await importInto(DAYS, [[...DAYS[0], ...DAYS[1]], DAYS[1], DAYS[2]]);
    expect(result).toMatchObject({ added: 0, dives: 5 });
    expect(trips).toEqual(SHAPE);
  });

  it('keeps manually added dives apart that only share their time', async () => {
    const theirs = edited(4, { depth: 30 });
    const { result } = await importInto(DAYS, theirs);
    expect(result).toMatchObject({ added: 1, dives: 6 });
  });
});
