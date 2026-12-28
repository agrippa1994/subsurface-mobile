// AI-generated (Claude)
// The presets and the builder's wording against what the bindings really offer:
// a preset is a configuration, and StatsState would quietly correct a wrong one.

import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { StatsChartConfig, StatsChartConfigInput } from '../src/models';
import { setDeviceClock } from '../src/models/date-format';
import { chartInWords } from '../src/models/stats-chart-bins';
import {
  chartOptionLabel,
  groupVariables,
  phoneFriendlyChart,
} from '../src/models/stats-chart-words';
import { chartRows } from '../src/models/stats-chart-rows';
import { chartSummary, selectionReadout } from '../src/models/stats-chart-readout';
import { foldSeries } from '../src/models/stats-chart-series';
import { STATS_PRESETS, type StatsPreset } from '../src/models/stats-chart-config';
import { overviewCharts } from '../src/models/stats-overview';
import { buildScene, hitTest } from '../src/models/stats-chart-layout';
import { IMPERIAL_UNITS, METRIC_UNITS } from '../src/models/units';
import { fixture } from './harness/fixtures';
import { inGerman } from './harness/german';
import { growth, LINEAR_FOR_TEN } from './harness/growth';
import { SsrfHost } from './harness/ssrf-host';
import { countsChart } from './harness/stats-charts';

let host: SsrfHost;

beforeAll(async () => {
  host = new SsrfHost();
  await host.loadFromXML(join(fixture('abitofeverything.ssrf'), '../../../subsurface.xml'));
});

afterAll(async () => {
  await host.close();
});

describe('every preset', () => {
  for (const preset of STATS_PRESETS) {
    it(`${preset.key} stays what it says, and has something to show`, async () => {
      const result = await host.statsChart({ config: preset.config });
      for (const key of ['var1', 'var2', 'operation', 'sort', 'chart'] as const) {
        if (preset.config[key] !== undefined) {
          expect(result.config[key]).toEqual(preset.config[key]);
        }
      }
      expect(result.chart?.family).not.toBe('empty');
      expect(result.config).toEqual((await host.statsChart({ config: result.config })).config);
    });
  }

  it('picks the binners its detail names, in either unit', async () => {
    for (const units of [METRIC_UNITS, IMPERIAL_UNITS]) {
      const byKey = async (key: StatsPreset['key']) => {
        const preset = STATS_PRESETS.find((p) => p.key === key)!;
        const { options, config } = await host.statsChart({
          config: preset.config,
          units,
        });
        return options.binners1[config.binner1];
      };
      expect(await byKey('sacDepth')).toBe('none');
      expect(await byKey('yearMode')).toBe('Yearly');
      expect(await byKey('depthHistogram')).toBe(
        units === IMPERIAL_UNITS ? 'in 15 ft steps' : 'in 5 m steps',
      );
    }
  });
});

describe('the overview', () => {
  const chartOf = async (key: string, period: 'month' | 'year', units = METRIC_UNITS) => {
    const { config } = overviewCharts(period).find((chart) => chart.key === key)!;
    return host.statsChart({ config, units });
  };
  const binner = async (...chart: Parameters<typeof chartOf>) => {
    const { options, config } = await chartOf(...chart);
    return options.binners1[config.binner1];
  };

  it('cuts its charts as their titles and axes say, in either unit', async () => {
    expect(await binner('dives', 'year')).toBe('Yearly');
    expect(await binner('sac', 'month')).toBe('Monthly');
    expect(await binner('depth', 'year')).toBe('in 10 m steps');
    expect(await binner('depth', 'year', IMPERIAL_UNITS)).toBe('in 30 ft steps');
    expect(await binner('duration', 'year')).toBe('in 10 min steps');
  });

  it('counts what the core counts, and shows the years between that had no dive', async () => {
    const { yearly, byDepth, total } = await host.getStatistics();
    const { chart } = await chartOf('dives', 'year');
    if (chart?.family !== 'counts') throw new Error('expected a count chart');
    const counted = new Map(yearly.map((year) => [String(year.period), year.selectionSize]));
    expect(chart.items.length).toBeGreaterThan(1);
    chart.items.forEach(({ label, count }, index) => {
      expect(count).toBe(counted.get(label) ?? 0);
      expect(Number(label)).toBe(Number(chart.items[0].label) + index);
    });
    const { chart: depths } = await chartOf('depth', 'year');
    if (depths?.family !== 'counts') throw new Error('expected a count chart');
    expect(depths.items.map((item) => item.count)).toEqual(
      byDepth.slice(1, depths.items.length + 1).map((bucket) => bucket.selectionSize),
    );
    expect(depths.items.reduce((acc, item) => acc + item.count, 0)).toBe(total.selectionSize);
  });

  it('averages SAC by dive time, as the tiles do', async () => {
    const { yearly } = await host.getStatistics();
    const { chart } = await chartOf('sac', 'year');
    if (chart?.family !== 'values') throw new Error('expected a value chart');
    const byYear = new Map(yearly.map((year) => [String(year.period), year.avgSacMlPerMin / 1000]));
    const measured = chart.items.filter((item) => item.value !== null);
    expect(measured.length).toBeGreaterThan(0);
    for (const { label, value } of measured) {
      expect(value).toBeCloseTo(byYear.get(label)!, 1);
    }
  });
});

describe('the builder', () => {
  it('has a group for every variable of the desktop', async () => {
    const { options } = await host.statsChart();
    const groups = groupVariables(options.var1);
    expect(groups.map((g) => g.title)).not.toContain('Other');
    expect(groups.flatMap((g) => g.variables)).toHaveLength(options.var1.length);
  });

  it('turns a list of sites into rows on choosing it, and keeps them when read back', async () => {
    const first = await host.statsChart({ config: { var1: 'Date' } });
    const change = { kind: 'var1', value: 'Dive site' } as const;
    const changed = await host.statsChart({ config: first.config, change });
    const friendly = phoneFriendlyChart(change, changed.config, changed.options);
    expect(friendly).toEqual({ type: changed.config.chart.type, subtype: 'Horizontal' });
    const settled = await host.statsChart({
      config: changed.config,
      change: { kind: 'chart', value: friendly! },
    });
    expect(settled.chart).toMatchObject({ family: 'counts', horizontal: true });
    expect(settled.config.chart.subtype).toBe('Horizontal');
  });

  it('never offers two charts under one name', async () => {
    const { options } = await host.statsChart();
    for (const var1 of options.var1.map((v) => v.name)) {
      for (const var2 of [null, 'SAC', 'Dive mode', 'Date']) {
        const result = await host.statsChart({ config: { var1, var2 } });
        const labels = result.options.charts.map(chartOptionLabel);
        expect(new Set(labels).size).toBe(labels.length);
      }
    }
  });
});

describe("the core's own names for bins", () => {
  // A dive of every mode, gas type and weekday there is. The first of March was a Sunday.
  const MODES = ['OC', 'CCR', 'PSCR', 'Freedive', 'OC', 'OC', 'OC'];
  const GASES = ['', "o2='32%'", "o2='16%' he='45%'", "o2='21%' he='35%'", "o2='30%' he='30%'", "o2='100%'", ''];
  const dive = (index: number) => `<dive number='${index + 1}' tags='Open circuit' rating='${index % 6}'
      date='2026-03-0${index + 1}' time='10:00:00' duration='40:00 min'>
    <cylinder size='11.1 l' workpressure='207 bar' start='200 bar' end='60 bar' ${GASES[index]} />
    <divecomputer model='${index === 0 ? 'manually added dive' : 'Test'}' dctype='${MODES[index]}'>
      <depth max='20 m' mean='12 m' />
      <sample time='1:00 min' depth='20 m' ${index === 0 ? "ndl='1:00 min'" : "in_deco='1'"} />
      <sample time='2:30 min' depth='20 m' />
    </divecomputer>
  </dive>`;
  let log: SsrfHost;

  beforeAll(async () => {
    log = new SsrfHost();
    const dives = MODES.map((_, index) => dive(index)).join('');
    const xml = `<divelog program='subsurface' version='3'><dives>${dives}</dives></divelog>`;
    await log.loadFromXML(new TextEncoder().encode(xml).buffer as ArrayBuffer);
  });
  afterAll(async () => {
    setDeviceClock({ locale: 'en-GB', uses24Hour: true });
    await log.close();
  });

  /** The rows of the dives counted by a variable, on a German phone. */
  const german = async (config: StatsChartConfigInput, units = METRIC_UNITS) => {
    setDeviceClock({ locale: 'de-DE', uses24Hour: true });
    const result = await log.statsChart({ config, units });
    return inGerman(() => chartRows(chartInWords(result).chart!));
  };
  const labels = async (var1: string) => (await german({ var1 })).map(({ label }) => label);

  it('are all known, and read in German', async () => {
    expect(await labels('Dive mode')).toEqual(['Offener Kreislauf', 'CCR', 'pSCR', 'Apnoe']);
    expect(await labels('Gas type')).toEqual([
      'Luft',
      'Nitrox',
      'Hypoxisches Trimix',
      'Normoxisches Trimix',
      'Hyperoxisches Trimix',
      'Sauerstoff',
    ]);
    expect(await labels('Day of week')).toEqual([
      'Sonntag',
      'Montag',
      'Dienstag',
      'Mittwoch',
      'Donnerstag',
      'Freitag',
      'Samstag',
    ]);
    expect(await labels('Rating')).toEqual([
      'Nicht festgelegt',
      '1 Stern',
      '2 Sterne',
      '3 Sterne',
      '4 Sterne',
      '5 Sterne',
    ]);
    expect(await labels('Dive computer')).toEqual(['Test', 'Manuell hinzugefügter Tauchgang']);
    expect(await labels('NDL / Deco time')).toEqual(['NDL 0–2', 'Deko 0–2']);
    // The diver's own, though it reads the same.
    expect(await labels('Tags')).toEqual(['Open circuit']);
  });

  it('are translated as the series of a stack, and in the steps of a scale', async () => {
    const [year] = await german({
      var1: 'Date',
      binner1: 1,
      var2: 'Dive mode',
      chart: { type: 'HistogramStacked', subtype: 'VerticalStacked' },
    });
    expect(year.detail).toBe('Offener Kreislauf: 4, CCR: 1, pSCR: 1, Apnoe: 1');
    const sac = await german({ var1: 'SAC' }, IMPERIAL_UNITS);
    expect(sac.length).toBeGreaterThan(0);
    for (const { label } of sac) {
      expect(label).toMatch(/^\d,\d\d–\d,\d\d cuft\/min$/);
    }
  });
});

describe('every kind of chart, end to end on the large log', () => {
  const configs = async (): Promise<StatsChartConfig[]> => {
    const out: StatsChartConfig[] = [];
    for (const preset of STATS_PRESETS) {
      out.push((await host.statsChart({ config: preset.config })).config);
    }
    return out;
  };

  it('draws, hit-tests, reads and summarises', async () => {
    for (const config of await configs()) {
      const result = chartInWords(await host.statsChart({ config }));
      const chart = foldSeries(result.chart!);
      const summary = chartSummary(result.config, chart, result.dives);
      expect(summary.length).toBeGreaterThan(10);
      expect(summary).not.toMatch(/NaN|undefined|null/);
      const rows = chartRows(chart);
      for (const row of rows) {
        expect(row.accessibilityLabel).not.toMatch(/NaN|undefined/);
        expect(row.label).not.toBe('');
      }
      const scene = buildScene(chart, 390, 300);
      for (const x of [scene.plot.left + 5, 195, scene.plot.left + scene.plot.width - 5]) {
        const hit = hitTest(scene, x, scene.plot.top + scene.plot.height - 2);
        if (hit) {
          const readout = selectionReadout(chart, hit);
          expect(readout).not.toBeNull();
          expect(JSON.stringify(readout)).not.toMatch(/NaN|undefined/);
        }
      }
    }
  });

  it('builds a chart in a time that scales with its bins', async () => {
    const chart = (bins: number) => {
      const counts = countsChart(Array.from({ length: bins }, (_, index) => ({ count: index % 7 })));
      return () => buildScene(counts, 390, 300);
    };
    expect(await growth(chart(600), chart(6000), 20)).toBeLessThan(LINEAR_FOR_TEN);
  });

  it('the largest chart of the real log stays cheap to carry', async () => {
    const result = await host.statsChart({ config: { var1: 'Dive #', binner1: 0, var2: 'Max. Depth' } });
    expect(JSON.stringify(result).length).toBeLessThan(200_000);
  });
});
