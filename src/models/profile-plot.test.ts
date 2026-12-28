// AI-generated (Claude)
// Tests for the profile presentation model.
//
// The interesting cases need a real plot_info, so most of this drives the
// bindings over the host harness: a Suunto import (the dive the task 08
// acceptance is about) and a hand-checked logbook fixture.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { join } from 'node:path';

import type { Dive, PlotInfo } from './index';
import {
  buildProfilePlot,
  dcCeilingMm,
  DEFAULT_PROFILE_SERIES,
  EMPTY_PROFILE_PLOT,
  profileSummary,
  type Point,
} from './profile-plot';
import { depthTicks, pressureAxis, temperatureAxis, timeTicks, windowPoints } from './profile-axes';
import { nearestSampleIndex, readoutAt, readoutLayout } from './profile-readout';
import { inGerman } from '../../tests/harness/german';
import { SsrfHost } from '../../tests/harness/ssrf-host';
import { fixture, REPO_ROOT } from '../../tests/harness/fixtures';
import { inUnit, IMPERIAL_UNITS, METRIC_UNITS } from './units';

describe('depthTicks', () => {
  it('places metric gridlines at round metres', () => {
    // 45 m deep: a 10 m step keeps the count at or under six.
    expect(depthTicks(45000, METRIC_UNITS).map((t) => t.label)).toEqual(['10', '20', '30', '40']);
  });

  it('places imperial gridlines at round feet', () => {
    const ticks = depthTicks(45000, IMPERIAL_UNITS);
    expect(ticks.map((t) => t.label)).toEqual(['30', '60', '90', '120']);
    // The tick value stays in millimetres - 30 ft is 9144 mm.
    expect(ticks[0].value).toBeCloseTo(9144, 0);
  });

  it('widens the step rather than crowd the axis', () => {
    expect(depthTicks(120000, METRIC_UNITS).length).toBeLessThanOrEqual(6);
    expect(depthTicks(6000, METRIC_UNITS).map((t) => t.label)).toEqual(['5']);
  });

  it('returns nothing for a dive with no depth', () => {
    expect(depthTicks(0, METRIC_UNITS)).toEqual([]);
  });
});

describe('timeTicks', () => {
  it('labels round minutes', () => {
    expect(timeTicks(45 * 60).map((t) => t.label)).toEqual(['10', '20', '30', '40']);
  });

  it('keeps a long dive under the tick budget', () => {
    expect(timeTicks(6 * 3600).length).toBeLessThanOrEqual(6);
  });

  it('returns nothing for an empty profile', () => {
    expect(timeTicks(0)).toEqual([]);
  });
});

describe('buildProfilePlot', () => {
  it('handles a profile with no samples', () => {
    const empty = {
      nr: 0,
      nrCylinders: 0,
      maxtimeSec: 0,
      maxDepthMm: 0,
      entry: [],
      pressures: { sensor: [], interpolated: [] },
    } as unknown as PlotInfo;
    expect(buildProfilePlot(empty)).toBe(EMPTY_PROFILE_PLOT);
  });
});

describe('windowPoints', () => {
  const points: Point[] = Array.from({ length: 100 }, (_, i) => ({ sec: i * 10, value: i }));

  it('keeps the points bracketing the window', () => {
    const windowed = windowPoints(points, 300, 400);
    expect(windowed[0].sec).toBeLessThanOrEqual(300);
    expect(windowed[windowed.length - 1].sec).toBeGreaterThanOrEqual(400);
  });

  it('returns everything when the window covers the series', () => {
    expect(windowPoints(points, 0, 1000)).toHaveLength(points.length);
  });

  it('thins to the requested budget', () => {
    const windowed = windowPoints(points, 0, 1000, 20);
    expect(windowed.length).toBeLessThanOrEqual(20);
    // Still in time order.
    for (let i = 1; i < windowed.length; i++) {
      expect(windowed[i].sec).toBeGreaterThanOrEqual(windowed[i - 1].sec);
    }
  });

  it('keeps a spike that plain stride sampling would drop', () => {
    const spiky: Point[] = Array.from({ length: 100 }, (_, i) => ({
      sec: i,
      value: i === 37 ? 999 : 1,
    }));
    const windowed = windowPoints(spiky, 0, 100, 10);
    expect(windowed.some((point) => point.value === 999)).toBe(true);
  });

  it('handles an empty series', () => {
    expect(windowPoints([], 0, 100)).toEqual([]);
  });
});

describe('profileSummary', () => {
  const plot = {
    ...EMPTY_PROFILE_PLOT,
    maxSec: 2535,
    maxDepthMm: 20100,
    depth: [
      { sec: 0, value: 0 },
      { sec: 600, value: 20100 },
      { sec: 2535, value: 0 },
    ],
    temperature: [{ sec: 600, value: 283150 }],
    temperatureRange: { min: 283150, max: 289150 },
  };

  it('describes the shape of the dive, not the drawing', () => {
    expect(profileSummary(plot, METRIC_UNITS)).toBe(
      'Dive profile. maximum depth 20.1 m at 10:00, total time 42:15, ' +
        'water temperature 10 C to 16 C, no decompression obligation.'
    );
  });

  it('says when the dive went into deco', () => {
    const deco = { ...plot, ceiling: [{ sec: 900, value: 3000 }] };
    expect(profileSummary(deco, METRIC_UNITS)).toContain('the dive went into decompression');
  });

  it('says so rather than describing an empty chart', () => {
    expect(profileSummary(EMPTY_PROFILE_PLOT, METRIC_UNITS)).toBe(
      'Dive profile. This dive has no profile samples.'
    );
    // Even with both curves asked for: there is nothing to speak.
    const gf = { showGfNow: true, showGfSurface: true };
    expect(profileSummary(EMPTY_PROFILE_PLOT, METRIC_UNITS, gf)).toBe(
      'Dive profile. This dive has no profile samples.'
    );
  });
});

describe('EMPTY_PROFILE_PLOT', () => {
  it('carries every series, so callers need no null checks', () => {
    expect(EMPTY_PROFILE_PLOT.gfNow).toEqual([]);
    expect(EMPTY_PROFILE_PLOT.gfSurface).toEqual([]);
    expect(EMPTY_PROFILE_PLOT.gfRange).toEqual({ min: 0, max: 0 });
  });
});

describe('band axes', () => {
  const plot = {
    ...EMPTY_PROFILE_PLOT,
    temperature: [
      { sec: 0, value: 289150 },
      { sec: 600, value: 283150 },
    ],
    temperatureRange: { min: 283150, max: 289150 },
    pressures: [
      {
        cylinder: 0,
        points: [
          { sec: 0, value: 200000 },
          { sec: 600, value: 60000 },
        ],
      },
    ],
    pressureRange: { min: 60000, max: 200000 },
  };

  it('labels the band edges with the series extremes in the displayed unit', () => {
    expect(temperatureAxis(plot, METRIC_UNITS)).toEqual([
      { position: 0, label: '10' },
      { position: 1, label: '16' },
    ]);
    expect(pressureAxis(plot, METRIC_UNITS)).toEqual([
      { position: 0, label: '60' },
      { position: 1, label: '200' },
    ]);
    expect(pressureAxis(plot, IMPERIAL_UNITS)[1].label).toBe('2901');
  });

  it('keeps a decimal for a narrow range and labels a flat one once', () => {
    const narrow = { ...plot, temperatureRange: { min: 283150, max: 284150 } };
    expect(temperatureAxis(narrow, METRIC_UNITS).map((l) => l.label)).toEqual(['10.0', '11.0']);
    const german = inGerman(() => temperatureAxis(narrow, METRIC_UNITS));
    expect(german.map((l) => l.label)).toEqual(['10,0', '11,0']);
    const flat = { ...plot, temperatureRange: { min: 283150, max: 283150 } };
    expect(temperatureAxis(flat, METRIC_UNITS)).toEqual([{ position: 0, label: '10.0' }]);
  });

  it('has no labels for a series the dive does not carry', () => {
    expect(temperatureAxis(EMPTY_PROFILE_PLOT, METRIC_UNITS)).toEqual([]);
    expect(pressureAxis(EMPTY_PROFILE_PLOT, METRIC_UNITS)).toEqual([]);
  });
});

describe('temperatureValue', () => {
  it('converts to the displayed unit', () => {
    expect(inUnit('temperature', 293150, METRIC_UNITS)).toBeCloseTo(20, 6);
    expect(inUnit('temperature', 293150, IMPERIAL_UNITS)).toBeCloseTo(68, 6);
  });
});

describe('a Suunto-imported dive', () => {
  // TestDiveDM4.db is the DM4 fixture the task 05/06 suites already use; it is
  // the same dive the acceptance criteria compare against desktop Subsurface.
  let host: SsrfHost;
  let dive: Dive;
  let profile: PlotInfo;

  beforeAll(async () => {
    host = new SsrfHost();
    await host.importFile(fixture('TestDiveDM4.db'));
    const [summary] = await host.listDives();
    dive = await host.getDive(summary.id);
    profile = await host.getProfile(summary.id);
  });

  afterAll(async () => {
    await host?.close();
  });

  it('produces a depth curve covering the whole dive', () => {
    const plot = buildProfilePlot(profile, dive.dcs[0].events);
    expect(plot.depth.length).toBe(profile.entry.length);
    expect(plot.depth[0].sec).toBe(0);
    expect(plot.maxSec).toBeGreaterThan(0);
    // The depth axis covers both the plotted samples and the maximum the core
    // reports for the dive - they differ slightly, because plot_info's maxdepth
    // comes from the dive's own record, not from the interpolated samples.
    expect(plot.maxDepthMm).toBeGreaterThanOrEqual(Math.max(...plot.depth.map((p) => p.value)));
    expect(plot.maxDepthMm).toBeGreaterThanOrEqual(dive.maxDepthMm);
    // Time only moves forward.
    for (let i = 1; i < plot.depth.length; i++) {
      expect(plot.depth[i].sec).toBeGreaterThanOrEqual(plot.depth[i - 1].sec);
    }
  });

  it('keeps every event inside the plotted time range and on the depth curve', () => {
    const plot = buildProfilePlot(profile, dive.dcs[0].events);
    for (const event of plot.events) {
      expect(event.sec).toBeGreaterThanOrEqual(0);
      expect(event.sec).toBeLessThanOrEqual(plot.maxSec);
      expect(event.depthMm).toBeGreaterThanOrEqual(0);
      expect(event.depthMm).toBeLessThanOrEqual(plot.maxDepthMm);
    }
  });

  it('reads a sample back out for the scrubber', () => {
    const readout = readoutAt(profile, Math.round(profile.maxtimeSec / 2), METRIC_UNITS);
    expect(readout).not.toBeNull();
    expect(readout!.depthText).toMatch(/ m$/);
    expect(readout!.timeText).toMatch(/^\d+:\d{2}/);
  });

  it('answers the scrubber in imperial too', () => {
    const readout = readoutAt(profile, 60, IMPERIAL_UNITS);
    expect(readout!.depthText).toMatch(/ ft$/);
  });

  it('writes no decimal point in German, in the readout or to VoiceOver', () => {
    const point = /\d\.\d/;
    const plot = buildProfilePlot(profile, dive.dcs[0]?.events ?? []);
    const texts = () => [
      profileSummary(plot, METRIC_UNITS),
      ...readoutLayout(profile, METRIC_UNITS).flatMap(({ widest }) => widest),
    ];
    expect(texts().join()).toMatch(point);
    expect(inGerman(texts).join()).not.toMatch(point);
  });
});

describe('a logbook with temperature, pressure and deco', () => {
  const SAMPLE = join(REPO_ROOT, 'assets/sample/sample-log.ssrf');
  let host: SsrfHost;

  beforeAll(async () => {
    host = new SsrfHost();
    await host.loadFromXML(SAMPLE);
  });

  afterAll(async () => {
    await host?.close();
  });

  it('builds every series for every dive without going out of range', async () => {
    const summaries = await host.listDives();
    let sawTemperature = false;
    let sawPressure = false;
    let sawCeiling = false;

    for (const summary of summaries) {
      const dive = await host.getDive(summary.id);
      const profile = await host.getProfile(summary.id);
      const plot = buildProfilePlot(profile, dive.dcs[0]?.events ?? []);

      expect(plot.depth.length).toBe(profile.entry.length);
      expect(plot.pressures.length).toBeLessThanOrEqual(profile.nrCylinders);
      for (const series of plot.pressures) {
        expect(series.points.length).toBeGreaterThan(1);
        for (const point of series.points) {
          expect(point.value).toBeGreaterThan(0);
          expect(point.sec).toBeLessThanOrEqual(plot.maxSec);
        }
        sawPressure = true;
      }
      if (plot.temperature.length > 0) {
        sawTemperature = true;
        expect(plot.temperatureRange.min).toBeLessThanOrEqual(plot.temperatureRange.max);
        // Water, not absolute zero and not boiling.
        expect(plot.temperatureRange.min).toBeGreaterThan(250000);
        expect(plot.temperatureRange.max).toBeLessThan(330000);
      }
      if (plot.ceiling.length > 0) {
        sawCeiling = true;
        for (const point of plot.ceiling) {
          expect(point.value).toBeGreaterThan(0);
          // A ceiling is never deeper than the dive itself.
          expect(point.value).toBeLessThanOrEqual(plot.maxDepthMm);
        }
      }
    }

    expect(sawTemperature).toBe(true);
    expect(sawPressure).toBe(true);
    expect(sawCeiling).toBe(true);
  });

  // The readout must not jump while scrubbing: no value longer than the width
  // reserved for its field (tabular digits, so character count is width), and
  // the fields a logbook like this carries are all there.
  it('reserves enough width for every scrubber readout value', async () => {
    const options = { showGfNow: true, showGfSurface: true };
    const seen = new Set<string>();
    for (const system of [METRIC_UNITS, IMPERIAL_UNITS]) {
      for (const summary of await host.listDives()) {
        const profile = await host.getProfile(summary.id);
        const slots = readoutLayout(profile, system, options);
        expect(slots.slice(0, 2).map((slot) => slot.key)).toEqual(['time', 'depth']);

        for (const entry of profile.entry) {
          const readout = readoutAt(profile, entry.sec, system)!;
          for (const slot of slots) {
            seen.add(slot.key.replace(/-\d+$/, ''));
            const text = slot.read(readout);
            const reserved = Math.max(...slot.widest.map((widest) => widest.length));
            expect(text.length, `${slot.key} "${text}"`).toBeLessThanOrEqual(reserved);
          }
        }
      }
    }
    expect([...seen].sort()).toEqual(
      [
        'deco',
        'deco-calc',
        'deco-fresh',
        'depth',
        'gf-now',
        'gf-surface',
        'pressure',
        'temperature',
        'time',
      ].sort()
    );
  });

  // The two gradient factors reach TS in different units - current_gf is a
  // fraction of the M-value, surface_gf is already percent (profile.cpp:967 vs
  // :973). Getting that wrong is a silent 100x, so it is checked against the raw
  // entries rather than against a plausible-looking range.
  it('puts both gradient factors on one percent scale', async () => {
    const summaries = await host.listDives();
    let sawGfNow = false;
    let sawGfSurface = false;

    for (const summary of summaries) {
      const dive = await host.getDive(summary.id);
      const profile = await host.getProfile(summary.id);
      const plot = buildProfilePlot(profile, dive.dcs[0]?.events ?? []);

      const nowEntries = profile.entry.filter((entry) => entry.currentGf > 0);
      const surfaceEntries = profile.entry.filter((entry) => entry.surfaceGf > 0);
      expect(plot.gfNow.length).toBe(nowEntries.length);
      expect(plot.gfSurface.length).toBe(surfaceEntries.length);

      plot.gfNow.forEach((point, index) => {
        expect(point.sec).toBe(nowEntries[index].sec);
        expect(point.value).toBeCloseTo(nowEntries[index].currentGf * 100, 6);
        expect(point.value).toBeGreaterThan(0);
        sawGfNow = true;
      });
      plot.gfSurface.forEach((point, index) => {
        expect(point.sec).toBe(surfaceEntries[index].sec);
        // Not multiplied a second time.
        expect(point.value).toBeCloseTo(surfaceEntries[index].surfaceGf, 6);
        sawGfSurface = true;
      });

      // The M-value limit keeps a fixed height, and an excursion past it is
      // still inside the band.
      expect(plot.gfRange.min).toBe(0);
      expect(plot.gfRange.max).toBeGreaterThanOrEqual(100);
      for (const point of [...plot.gfNow, ...plot.gfSurface]) {
        expect(point.value).toBeLessThanOrEqual(plot.gfRange.max);
      }
    }

    expect(sawGfNow).toBe(true);
    expect(sawGfSurface).toBe(true);
  });

  it('reads both gradient factors out for the scrubber', async () => {
    const summaries = await host.listDives();
    for (const summary of summaries) {
      const profile = await host.getProfile(summary.id);
      const index = profile.entry.findIndex((entry) => entry.surfaceGf > 0);
      if (index < 0) {
        continue;
      }
      const entry = profile.entry[index];
      const readout = readoutAt(profile, entry.sec, METRIC_UNITS);
      expect(readout!.gfSurfaceText).toBe(`${Math.round(entry.surfaceGf)}%`);
      expect(readout!.gfNowText).toBe(
        entry.currentGf > 0 ? `${Math.round(entry.currentGf * 100)}%` : null
      );
      return;
    }
    throw new Error('no sample in the fixture carries a surface gradient factor');
  });

  it('speaks a gradient factor only when its curve is shown', async () => {
    const [summary] = await host.listDives();
    const dive = await host.getDive(summary.id);
    const profile = await host.getProfile(summary.id);
    const plot = buildProfilePlot(profile, dive.dcs[0]?.events ?? []);

    expect(profileSummary(plot, METRIC_UNITS)).not.toMatch(/gradient factor/);
    expect(profileSummary(plot, METRIC_UNITS, { showGfSurface: true })).toMatch(
      /highest surface gradient factor \d+ percent/
    );
    expect(profileSummary(plot, METRIC_UNITS, { showGfNow: true })).toMatch(
      /highest gradient factor at depth \d+ percent/
    );
  });

  it('finds the sample nearest a time', async () => {
    const [summary] = await host.listDives();
    const profile = await host.getProfile(summary.id);

    expect(nearestSampleIndex(profile, -100)).toBe(0);
    expect(nearestSampleIndex(profile, profile.maxtimeSec + 10000)).toBe(profile.entry.length - 1);

    // Whatever comes back is at least as close as its neighbours.
    const target = Math.round(profile.maxtimeSec * 0.37);
    const index = nearestSampleIndex(profile, target);
    const distance = Math.abs(profile.entry[index].sec - target);
    for (const neighbour of [index - 1, index + 1]) {
      if (neighbour >= 0 && neighbour < profile.entry.length) {
        expect(Math.abs(profile.entry[neighbour].sec - target)).toBeGreaterThanOrEqual(distance);
      }
    }
  });
});

describe('the two ceilings and the 3 m grid', () => {
  /** A synthetic plot: in deco from 600 s to 1200 s, the computer's stop at 6 m. */
  function decoPlot(): PlotInfo {
    const entry = [0, 300, 600, 900, 1200, 1500].map((sec) => ({
      sec,
      depthMm: sec === 0 || sec === 1500 ? 0 : 30000,
      temperatureMkelvin: 0,
      // The core's ceiling, deeper than the computer's stop near the end.
      ceilingMm: sec >= 600 && sec <= 1200 ? 4500 : 0,
      inDeco: sec >= 600 && sec <= 1200,
      stopdepthMm: sec >= 600 && sec <= 1200 ? 6000 : 0,
      ndlSec: sec < 600 ? 600 - sec : 0,
      currentGf: 0,
      surfaceGf: 0,
    }));
    // A stop reported deeper than the diver is drawn at the diver.
    entry[4] = { ...entry[4], depthMm: 5000 };
    return {
      nrCylinders: 0,
      maxtimeSec: 1500,
      maxDepthMm: 30000,
      entry,
      pressures: { sensor: [], interpolated: [] },
    } as unknown as PlotInfo;
  }

  it("keeps the computer's ceiling apart from the core's", () => {
    const plot = buildProfilePlot(decoPlot());
    expect(plot.ceiling.map((p) => p.value)).toEqual([4500, 4500, 4500]);
    // One point per sample, 0 out of deco, never below the diver (5 m at 1200 s).
    expect(plot.dcCeiling.map((p) => p.value)).toEqual([0, 0, 6000, 6000, 5000, 0]);
    expect(dcCeilingMm(decoPlot().entry[2])).toBe(6000);
  });

  it('has no computer ceiling for a dive the computer never put in deco', () => {
    const pi = decoPlot();
    const quiet = { ...pi, entry: pi.entry.map((e) => ({ ...e, inDeco: false })) } as PlotInfo;
    expect(buildProfilePlot(quiet).dcCeiling).toEqual([]);
  });

  it('names each ceiling in the readout, and only the ones shown', () => {
    const pi = decoPlot();
    const read = (series: Parameters<typeof readoutLayout>[2], sec: number) => {
      const readout = readoutAt(pi, sec, METRIC_UNITS);
      return readoutLayout(pi, METRIC_UNITS, series).map((slot) => slot.read(readout!));
    };
    expect(read({ showDcCeiling: true, showCalcCeiling: true }, 900)).toEqual(
      expect.arrayContaining(['DC ceiling 6 m', 'Calc ceiling 4.5 m']),
    );
    expect(read({ showDcCeiling: true, showCalcCeiling: false }, 900).join(' ')).not.toContain('Calc');
    expect(read({ showDcCeiling: false, showCalcCeiling: true }, 900).join(' ')).not.toContain('DC ceiling');
    // Out of deco the computer's slot says its NDL, marked apart from the
    // calculated one.
    expect(read(DEFAULT_PROFILE_SERIES, 300)).toContain('DC NDL 5:00');
  });

  it('says both ceilings to VoiceOver when they are drawn', () => {
    const plot = buildProfilePlot(decoPlot());
    const spoken = profileSummary(plot, METRIC_UNITS, { showDcCeiling: true, showCalcCeiling: true });
    expect(spoken).toContain('deepest dive computer ceiling 6 m');
    expect(spoken).toContain('deepest calculated ceiling 4.5 m');
    expect(profileSummary(plot, METRIC_UNITS)).not.toContain('ceiling');
  });

  it('matches the core defaults', () => {
    expect(DEFAULT_PROFILE_SERIES).toEqual({
      showGfNow: false,
      showGfSurface: false,
      showDcCeiling: true,
      showCalcCeiling: false,
      threeMeterGrid: false,
    });
  });

  it('puts a 3 m grid on multiples of three, in metres', () => {
    expect(depthTicks(16000, METRIC_UNITS, 6, true).map((t) => t.label)).toEqual(['3', '6', '9', '12', '15']);
    expect(depthTicks(45000, METRIC_UNITS, 6, true).map((t) => t.label)).toEqual(['15', '30', '45']);
  });

  it('quantizes in feet the way desktop does, not 3 m converted', () => {
    const ticks = depthTicks(45000, IMPERIAL_UNITS, 6, true);
    expect(ticks.map((t) => t.label)).toEqual(['30', '60', '90', '120']);
    expect(ticks[0].value).toBeCloseTo(9144, 0);
  });
});

// Subsurface's own NDL/TTS, and the same figures for clean tissues, on two
// manual dives an hour apart: the second starts with the first one's nitrogen.
describe('calculated NDL and TTS on a repetitive dive', () => {
  const host = new SsrfHost();
  // 2026-03-01 10:00:00. A: 40 min at 30 m. B: 45 min at 18 m, 1 h later.
  const WHEN = 1772359200;
  const A = { when: WHEN, durationSec: 2400, maxDepthMm: 30000 };
  const B = { when: WHEN + 2400 + 3600, durationSec: 2700, maxDepthMm: 18000 };
  let first: PlotInfo;
  let second: PlotInfo;

  beforeAll(async () => {
    const a = await host.addDive(A);
    const b = await host.addDive(B);
    first = await host.getProfile(a.id);
    second = await host.getProfile(b.id);
  });

  afterAll(async () => {
    await host.close();
  });

  /** The calculated NDL at the sample nearest `sec`. */
  const ndlAt = (pi: PlotInfo, sec: number) => pi.entry[nearestSampleIndex(pi, sec)].ndlCalcSec;

  it('reports no earlier load and no comparison for the first dive', () => {
    expect(first.surfaceIntervalSec).toBeNull();
    expect(first.fresh).toBeNull();
    expect(ndlAt(first, 300)).toBeGreaterThan(0);
  });

  it('carries the surface interval and a clean-tissue pass for the second', () => {
    expect(second.surfaceIntervalSec).toBe(3600);
    expect(second.fresh?.ndlCalcSec).toHaveLength(second.entry.length);
    const index = nearestSampleIndex(second, 300);
    // Residual nitrogen shortens the NDL; clean tissues do not.
    expect(second.fresh!.ndlCalcSec[index]).toBeGreaterThan(second.entry[index].ndlCalcSec);
    expect(second.entry[index].ndlCalcSec).toBeGreaterThan(0);
  });

  it('leaves the dive computer figures alone', () => {
    // Neither dive has dive computer samples, so there is nothing real to
    // report - in particular not the 2h the core writes into `ndl` shallower
    // than 3 m when it calculates.
    for (const entry of [...first.entry, ...second.entry]) {
      expect(entry.ndlSec).toBeLessThanOrEqual(0);
      expect(entry.ttsSec).toBe(0);
    }
  });

  it('reads the calculated and the fresh figures in the scrubber', () => {
    const early = readoutAt(second, 300, METRIC_UNITS)!;
    expect(early.decoCalc?.kind).toBe('ndl');
    expect(early.decoFresh?.kind).toBe('ndl');
    expect(early.decoCalc?.text).not.toBe(early.decoFresh?.text);

    // Late in the dive the loaded tissues are in deco while clean ones are not
    // yet, or are with less to do.
    const late = readoutAt(second, 1800, METRIC_UNITS)!;
    expect(late.decoCalc?.kind).toBe('tts');

    const keys = readoutLayout(second, METRIC_UNITS).map((slot) => slot.key);
    expect(keys).toContain('deco-calc');
    expect(keys).toContain('deco-fresh');
    expect(readoutLayout(first, METRIC_UNITS).map((slot) => slot.key)).not.toContain('deco-fresh');
  });

  it('mentions the earlier dive in the plot and its summary', () => {
    const plot = buildProfilePlot(second);
    expect(plot.surfaceIntervalSec).toBe(3600);
    expect(profileSummary(plot, METRIC_UNITS)).toMatch(/nitrogen from a dive 1:00:00 earlier/);
    expect(buildProfilePlot(first).surfaceIntervalSec).toBeNull();
  });
});
