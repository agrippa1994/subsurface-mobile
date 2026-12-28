// AI-generated (Claude)
// Large-log performance (task 12, step 3).
//
// This runs on a host build under vitest, not on a phone, and on whatever else the
// machine is doing, so nothing here is held to a time. What is held is the shape of the
// cost (tests/harness/growth.ts): a per-dive cost that turns quadratic, a list that walks
// every sample, a profile that is rebuilt from the whole log. Work per dive that stays
// flat as the log grows is what makes a 600-dive log feel the same as a 60-dive one.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CONSTANT, growth, LINEAR_FOR_TEN } from './harness/growth';
import { writeLargeLog } from './harness/large-log';
import { SsrfHost } from './harness/ssrf-host';
import { groupDivesByTrip, sortDivesNewestFirst, toDiveRow } from '../src/models/dive-list';
import { buildProfilePlot } from '../src/models/profile-plot';
import { windowPoints } from '../src/models/profile-axes';
import { summaryTiles } from '../src/models/statistics';
import { barLines, overviewCharts } from '../src/models/stats-overview';
import type { DiveSummary } from '../src/models';
import { METRIC_UNITS } from '../src/models/units';

const LARGE = 600;
const SMALL = LARGE / 10;

describe('a large logbook', () => {
  const small = { host: new SsrfHost(), path: '', dives: [] as DiveSummary[] };
  const large = { host: new SsrfHost(), path: '', dives: [] as DiveSummary[] };

  beforeAll(async () => {
    for (const [log, count] of [[small, SMALL], [large, LARGE]] as const) {
      await log.host.configure();
      log.path = writeLargeLog(count, { everyDays: 3 });
      expect((await log.host.loadFromXML(log.path)).dives).toBe(count);
      log.dives = await log.host.listDives();
    }
  });

  afterAll(async () => {
    await small.host.close();
    await large.host.close();
  });

  it('parses in a time that scales with the file, not with its square', async () => {
    // A host of its own: a load hands out new dive ids, and the other tests hold theirs.
    const host = new SsrfHost();
    try {
      await host.configure();
      const factor = await growth(
        () => host.loadFromXML(small.path),
        () => host.loadFromXML(large.path),
        3,
      );
      expect(factor).toBeLessThan(LINEAR_FOR_TEN);
    } finally {
      await host.close();
    }
  });

  it('lists every dive in one call, without the samples', async () => {
    expect(large.dives).toHaveLength(LARGE);
    // The summary is what the list screen renders; it must not carry profiles,
    // or scrolling would drag the whole log through the bridge.
    expect(JSON.stringify(large.dives).length).toBeLessThan(LARGE * 1500);
    const factor = await growth(
      () => small.host.listDives(),
      () => large.host.listDives(),
    );
    expect(factor).toBeLessThan(LINEAR_FOR_TEN);
  });

  it('groups and formats the list in a time that scales with it', async () => {
    const format = (dives: DiveSummary[]) => () => {
      for (const section of groupDivesByTrip(sortDivesNewestFirst(dives))) {
        for (const dive of section.dives) {
          toDiveRow(dive, METRIC_UNITS);
        }
      }
    };
    expect(await growth(format(small.dives), format(large.dives), 20)).toBeLessThan(LINEAR_FOR_TEN);
  });

  it('opens one dive profile without touching the rest of the log', async () => {
    // The same dive in both: the logs repeat the same dives, and share their first ones.
    const index = SMALL / 2;
    const open = (log: typeof large) => () => log.host.getProfile(log.dives[index].id);
    expect(await growth(open(small), open(large))).toBeLessThan(CONSTANT);

    const profile = await open(large)();
    expect(profile.entry.length).toBeGreaterThan(0);
    const dive = await large.host.getDive(large.dives[index].id);
    const plot = buildProfilePlot(profile, dive.dcs[0]?.events ?? []);
    // Drawing thins the series to a few hundred points whatever the sample
    // count is, which is what keeps a zoom cheap.
    expect(windowPoints(plot.depth, 0, plot.maxSec, 600).length).toBeLessThanOrEqual(600);
  });

  it('computes the statistics overview in a time that scales with the log', async () => {
    const compute = (log: typeof large) => async () => {
      const stats = await log.host.getStatistics();
      summaryTiles(stats, METRIC_UNITS);
      for (const { config } of overviewCharts('year')) {
        barLines((await log.host.statsChart({ config })).chart!);
      }
      return stats;
    };
    expect((await compute(large)()).matched).toBe(LARGE);
    expect(await growth(compute(small), compute(large))).toBeLessThan(LINEAR_FOR_TEN);
  });
});
