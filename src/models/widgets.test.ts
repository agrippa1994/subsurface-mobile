// AI-generated (Claude)
// Tests for what the widgets show (src/models/widgets.ts).
//
// Small logbooks are written here and read by the real bindings, so that every total is
// the core's, as in the app. The last block does the same with the sample logbook.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { DiveSummary, PlotEntry } from './index';
import {
  buildWidgetSnapshot,
  diveEndInstant,
  downsampleProfile,
  totalsFilters,
  type WidgetSnapshotInput,
} from './widgets';
import { latestDive, wasDived } from './dive-list';
import { inGerman } from '../../tests/harness/german';
import { SsrfHost } from '../../tests/harness/ssrf-host';
import { REPO_ROOT } from '../../tests/harness/fixtures';
import { inZone } from '../../tests/harness/zone';
import { IMPERIAL_UNITS, METRIC_UNITS } from './units';

// Dates read as tests/setup-device-clock.ts sets the device: en-GB, 24-hour.
const links = { url: (path: string) => `subsurface://${path.replace(/^\//, '')}` };

function entry(sec: number, depthMm: number): PlotEntry {
  return { sec, depthMm } as PlotEntry;
}

/** Wall clock seconds of a UTC calendar date, the form the core stores. */
function wall(year: number, month: number, day: number, hour = 10): number {
  return Date.UTC(year, month - 1, day, hour) / 1000;
}

// 2026-11-09 12:00 UTC, with the phone on UTC.
const NOW = Date.UTC(2026, 10, 9, 12);

let host: SsrfHost;
beforeAll(() => {
  host = new SsrfHost();
});
afterAll(() => host.close());

/** What a snapshot of `logbook` is built from: its dives, and the core's statistics of them. */
async function read(
  logbook: string,
  overrides: Partial<WidgetSnapshotInput> = {},
): Promise<WidgetSnapshotInput> {
  await host.loadFromXML(new TextEncoder().encode(logbook).buffer as ArrayBuffer);
  const { all, year, last12 } = totalsFilters(NOW);
  return {
    dives: await host.listDives(),
    stats: {
      all: await host.getStatistics(all),
      year: await host.getStatistics(year),
      last12: await host.getStatistics(last12),
    },
    units: METRIC_UNITS,
    now: NOW,
    links,
    ...overrides,
  };
}

/** One dive of a logbook. `depths` is the deepest and the mean, in metres. */
function dive(
  number: number,
  start: string,
  minutes: number,
  depths: [number, number],
  { attributes = '', inside = '', model = 'Test' } = {},
): string {
  const [date, time] = start.split(' ');
  return `<dive number='${number}' date='${date}' time='${time}:00' duration='${minutes}:00 min' ${attributes}>
    ${inside}
    <divecomputer model='${model}'><depth max='${depths[0]} m' mean='${depths[1]} m' /></divecomputer>
  </dive>`;
}

const logbook = (...dives: string[]) => `<divelog program='subsurface' version='3'>
  <divesites>
    <site uuid='00000007' name='Blue Hole' /><site uuid='00000008' name='Canyon' />
  </divesites>
  <dives>${dives.join('\n')}</dives>
</divelog>`;

describe('diveEndInstant', () => {
  it('reads the stored wall clock in the phone zone', () => {
    // 10:00 wall clock, 50 min long, in Cairo two hours east of UTC: the dive ended
    // 10:50 local, which is 08:50 UTC.
    const dive = { when: wall(2026, 11, 1), durationSec: 50 * 60 };
    expect(inZone('Africa/Cairo', () => diveEndInstant(dive, NOW))).toBe(
      Date.UTC(2026, 10, 1, 8, 50),
    );
  });

  it('goes by the zone of the day of the dive, not of today', () => {
    // Summer time in Vienna ended on 25 October 2026, between the dive and NOW.
    const dive = { when: wall(2026, 10, 24, 14), durationSec: 3600 };
    expect(inZone('Europe/Vienna', () => diveEndInstant(dive, NOW))).toBe(
      Date.UTC(2026, 9, 24, 13),
    );
  });

  it('never lies in the future', () => {
    const dive = { when: wall(2026, 11, 9, 13), durationSec: 3600 };
    expect(diveEndInstant(dive, NOW)).toBe(NOW);
  });
});

describe('downsampleProfile', () => {
  it('keeps a short profile as it is, depths negative in the display unit', () => {
    const points = downsampleProfile([entry(0, 0), entry(60, 10_000), entry(120, 0)], METRIC_UNITS);
    expect(points).toEqual([
      { x: 0, y: -0 },
      { x: 1, y: -10 },
      { x: 2, y: -0 },
    ]);
    expect(downsampleProfile([entry(60, 10_000)], IMPERIAL_UNITS)[0].y).toBe(-33);
  });

  it('thins a long profile without losing the deepest point or the ends', () => {
    const entries = Array.from({ length: 1000 }, (_, i) =>
      entry(i * 10, i === 537 ? 40_000 : 10_000 + (i % 7) * 100),
    );
    entries[0] = entry(0, 0);
    entries[999] = entry(9990, 0);
    const points = downsampleProfile(entries, METRIC_UNITS, 48);
    expect(points).toHaveLength(48);
    expect(points[0]).toEqual({ x: 0, y: -0 });
    expect(points[47]).toEqual({ x: 166.5, y: -0 });
    expect(Math.min(...points.map((p) => p.y))).toBe(-40);
  });

  it('is empty for no samples', () => {
    expect(downsampleProfile([], METRIC_UNITS)).toEqual([]);
  });
});

describe('buildWidgetSnapshot', () => {
  const DIVES = logbook(
    dive(10, '2025-06-02 10:00', 40, [32, 15], { attributes: "divesiteid='00000007'" }),
    dive(11, '2026-03-14 10:00', 55, [18.4, 11], { attributes: "divesiteid='00000008'" }),
    dive(12, '2026-11-08 10:00', 47, [21.3, 12], {
      attributes: "divesiteid='00000008' rating='4'",
      inside: "<buddy>Alex</buddy><divetemperature water='24.5 C' />",
    }),
    // Neither of these happened, so no widget counts them.
    dive(13, '2026-11-09 09:00', 30, [60, 30], { model: 'planned dive' }),
    dive(14, '2026-11-09 08:00', 30, [55, 30], { attributes: "invalid='1'" }),
  );
  let logged: WidgetSnapshotInput;

  beforeAll(async () => {
    logged = await read(DIVES);
  });

  it('shows the newest dive that was dived', () => {
    expect(latestDive(logged.dives)?.number).toBe(12);
    const { lastDive } = buildWidgetSnapshot({
      ...logged,
      lastProfile: [entry(0, 0), entry(600, 21_300), entry(2820, 0)],
    });
    expect(lastDive).toMatchObject({
      hasDive: true,
      numberText: 'Dive 12',
      title: 'Canyon',
      dateText: '8 Nov 2026',
      depthText: '21.3 m',
      durationText: '47 min',
      temperatureText: '24.5 C',
      buddyText: 'Alex',
      rating: 4,
      profileMaxDepth: 21.3,
      depthUnit: 'm',
      url: `subsurface://dives/at/${wall(2026, 11, 8)}`,
    });
    expect(lastDive.endedAt).toBe((wall(2026, 11, 8) + 47 * 60) * 1000);
  });

  it('totals each period as the Statistics tab does', () => {
    const { totals } = buildWidgetSnapshot(logged);
    expect(totals.totalDives).toBe(3);
    expect(totals.periods.all).toMatchObject({
      label: 'All dives',
      dives: 3,
      hoursText: '2.4 h',
      deepestText: '32 m',
      deepestWhere: 'Blue Hole, 2 Jun 2025',
      longestText: '55 min',
      // By dive time: (40 * 15 + 55 * 11 + 47 * 12) / 142. The plain mean is 12.7 m.
      averageDepthText: '12.5 m',
      sites: 2,
    });
    expect(totals.periods.year).toMatchObject({
      label: '2026',
      dives: 2,
      deepestText: '21.3 m',
      deepestWhere: 'Canyon, 8 Nov 2026',
    });
    // June 2025 is more than twelve months before November 2026.
    expect(totals.periods.last12).toMatchObject({ label: 'Last 12 months', dives: 2 });
    expect(totals).toMatchObject({ previousMilestone: 0, nextMilestone: 50 });
  });

  it('counts dives per month over the last twelve, oldest first', () => {
    const { activity } = buildWidgetSnapshot(logged);
    // The device region's names (date-format.ts): en-GB spells September "Sept".
    expect(activity.months.map((m) => m.label)).toEqual([
      'Dec',
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sept',
      'Oct',
      'Nov',
    ]);
    expect(activity.months.map((m) => m.dives)).toEqual([0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(activity).toMatchObject({
      thisYear: 2,
      lastYear: 1,
      yearLabel: '2026',
      hoursText: '1.7 h',
      busiestText: 'Nov, 1 dive',
    });
  });

  it('has the last twelve months begin with a month, and leaves a later dive out of the bars', async () => {
    const at = await read(
      logbook(
        dive(1, '2025-11-30 10:00', 30, [10, 5]),
        dive(2, '2025-12-01 10:00', 30, [10, 5]),
        dive(3, '2026-12-24 10:00', 30, [10, 5]),
      ),
    );
    const { totals, activity } = buildWidgetSnapshot(at);
    expect(totals.periods.last12.dives).toBe(2);
    expect(activity.months.map((m) => m.dives)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('counts the surface interval from the end of the last dive', () => {
    const { surfaceInterval } = inZone('Atlantic/Azores', () => buildWidgetSnapshot(logged));
    expect(surfaceInterval).toMatchObject({
      hasDive: true,
      title: 'Canyon',
      numberText: 'Dive 12',
      endedAt: (wall(2026, 11, 8) + 47 * 60) * 1000 + 60 * 60_000,
    });
  });

  it('formats in the chosen unit system', () => {
    const { lastDive, totals } = buildWidgetSnapshot({ ...logged, units: IMPERIAL_UNITS });
    expect(lastDive.depthText).toBe('70 ft');
    expect(lastDive.temperatureText).toBe('76.1 F');
    expect(lastDive.depthUnit).toBe('ft');
    expect(totals.periods.all.deepestText).toBe('105 ft');
  });

  it('writes figures as German does', () => {
    const { lastDive, totals } = inGerman(() => buildWidgetSnapshot(logged));
    expect(lastDive).toMatchObject({ depthText: '21,3 m', temperatureText: '24,5 C' });
    expect(lastDive.text.inline).toBe('21,3 m, 47 min bei Canyon');
    expect(totals.periods.year).toMatchObject({ hoursText: '1,7 h', averageDepthText: '11,5 m' });
  });

  it('puts the milestone at the next fifty', async () => {
    const day = (i: number) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
    const many = Array.from({ length: 123 }, (_, i) => dive(i + 1, `${day(i)} 10:00`, 30, [10, 5]));
    const { totals } = buildWidgetSnapshot(await read(logbook(...many)));
    expect(totals).toMatchObject({ totalDives: 123, previousMilestone: 100, nextMilestone: 150 });
  });

  it('has something to say about an empty logbook', async () => {
    const snapshot = buildWidgetSnapshot(await read(logbook()));
    expect(snapshot.lastDive).toMatchObject({ hasDive: false, title: 'No dives yet', profile: [] });
    expect(snapshot.lastDive.url).toBe('subsurface://dives');
    expect(snapshot.surfaceInterval.hasDive).toBe(false);
    expect(snapshot.totals.periods.all).toMatchObject({
      dives: 0,
      deepestText: '-',
      deepestWhere: '',
      longestText: '-',
      averageDepthText: '-',
    });
    expect(snapshot.activity.busiestText).toBe('');
  });

  it('stays small enough to hand to WidgetKit', () => {
    const long = Array.from({ length: 5000 }, (_, i) => entry(i * 2, 15_000));
    const snapshot = buildWidgetSnapshot({ ...logged, lastProfile: long });
    expect(snapshot.lastDive.profile).toHaveLength(48);
    expect(JSON.stringify(snapshot).length).toBeLessThan(8000);
  });
});

describe('the bundled sample logbook', () => {
  it('builds every widget from what the core returns', async () => {
    const sample = await read(readFileSync(join(REPO_ROOT, 'assets/sample/sample-log.ssrf'), 'utf8'));
    const dives: readonly DiveSummary[] = sample.dives;
    const latest = latestDive(dives)!;
    const profile = (await host.getProfile(latest.id)).entry;
    const snapshot = buildWidgetSnapshot({ ...sample, lastProfile: profile });
    expect(snapshot.lastDive.hasDive).toBe(true);
    expect(snapshot.lastDive.url).toBe(`subsurface://dives/at/${latest.when}`);
    expect(snapshot.lastDive.profile.length).toBeGreaterThan(1);
    expect(snapshot.lastDive.profile.length).toBeLessThanOrEqual(48);
    // The miniature keeps the dive's deepest sample.
    const deepestSample = Math.max(...profile.map((e) => e.depthMm)) / 1000;
    expect(snapshot.lastDive.profileMaxDepth).toBeCloseTo(deepestSample, 1);
    expect(snapshot.totals.periods.all.dives).toBe(dives.filter(wasDived).length);
  });
});
