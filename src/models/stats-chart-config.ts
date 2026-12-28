// AI-generated (Claude)
import type { SFSymbol } from '@/constants/symbols';
import type en from '@/i18n/locales/en';
import type { StatsChartConfig, StatsChartConfigInput } from './index';

// --- Presets ---------------------------------------------------------------------

export type StatsPreset = {
  /** Its words are `stats.preset.<key>.title` and `.detail`. */
  key: keyof typeof en.stats.preset;
  icon: SFSymbol;
  config: StatsChartConfigInput;
};

/**
 * Useful questions, each an ordinary configuration. tests/stats-chart-presets.test.ts
 * holds the binner indices against upstream's lists: 0 is "none" for a continuous
 * variable, then its steps.
 */
export const STATS_PRESETS: readonly StatsPreset[] = [
  {
    key: 'sacDepth',
    icon: 'wind',
    config: { var1: 'Max. Depth', binner1: 0, var2: 'SAC' },
  },
  {
    key: 'depthTemperature',
    icon: 'thermometer.medium',
    config: { var1: 'Max. Depth', binner1: 0, var2: 'Water temperature' },
  },
  {
    key: 'yearMode',
    icon: 'chart.bar.fill',
    config: {
      var1: 'Date',
      binner1: 1,
      var2: 'Dive mode',
      chart: { type: 'HistogramStacked', subtype: 'VerticalStacked' },
    },
  },
  {
    key: 'sacYear',
    icon: 'chart.line.downtrend.xyaxis',
    config: {
      var1: 'Date',
      binner1: 1,
      var2: 'SAC',
      operation: 'Median',
      chart: { type: 'HistogramValue', subtype: 'Vertical' },
    },
  },
  {
    key: 'sites',
    icon: 'mappin.and.ellipse',
    config: {
      var1: 'Dive site',
      chart: { type: 'DiscreteCount', subtype: 'Horizontal' },
      sort: 'Count',
    },
  },
  {
    key: 'people',
    icon: 'person.2.fill',
    config: {
      var1: 'People',
      chart: { type: 'DiscreteCount', subtype: 'Horizontal' },
      sort: 'Count',
    },
  },
  {
    key: 'depthHistogram',
    icon: 'arrow.down.to.line',
    config: {
      var1: 'Max. Depth',
      binner1: 1,
      chart: { type: 'HistogramCount', subtype: 'Vertical' },
      features: {
        labels: false,
        legend: true,
        median: true,
        mean: true,
        quartiles: true,
        regression: true,
        confidence: true,
      },
    },
  },
  {
    key: 'durationDepth',
    icon: 'timer',
    config: { var1: 'Max. Depth', binner1: 0, var2: 'Duration' },
  },
  {
    key: 'temperatureMonth',
    icon: 'calendar',
    config: {
      var1: 'Month of year',
      var2: 'Water temperature',
      chart: { type: 'DiscreteBox', subtype: 'Box' },
    },
  },
  {
    key: 'gases',
    icon: 'circle.hexagongrid',
    config: {
      var1: 'Gas type',
      chart: { type: 'Pie', subtype: 'Pie' },
      sort: 'Count',
    },
  },
  {
    key: 'weekday',
    icon: 'calendar.day.timeline.left',
    config: { var1: 'Day of week', chart: { type: 'DiscreteCount', subtype: 'Vertical' } },
  },
];

/** The chart a configuration is first asked for when there is none yet. */
export const DEFAULT_STATS_CONFIG: StatsChartConfigInput = STATS_PRESETS[0].config;

/**
 * Reads a saved configuration. Its content is checked by the bindings, which complete
 * or correct anything they do not recognise; this only guards the shape.
 */
export function parseStatsConfig(raw: unknown): StatsChartConfig | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const config = raw as Partial<StatsChartConfig>;
  return typeof config.var1 === 'string' && typeof config.chart === 'object' && config.chart !== null
    ? (config as StatsChartConfig)
    : null;
}
