// AI-generated (Claude)
import type { SFSymbol } from '@/constants/symbols';
import type { StatsChartConfig, StatsChartConfigInput } from './index';
import { t } from '@/i18n';

// --- Presets ---------------------------------------------------------------------

export type StatsPreset = {
  key: string;
  /** Getters on the presets below: looked up in the language in force. */
  readonly title: string;
  readonly detail: string;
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
    key: 'sac-depth',
    get title() {
      return t('stats.preset.sacDepth.title');
    },
    get detail() {
      return t('stats.preset.sacDepth.detail');
    },
    icon: 'wind',
    config: { var1: 'Max. Depth', binner1: 0, var2: 'SAC' },
  },
  {
    key: 'depth-temperature',
    get title() {
      return t('stats.preset.depthTemperature.title');
    },
    get detail() {
      return t('stats.preset.depthTemperature.detail');
    },
    icon: 'thermometer.medium',
    config: { var1: 'Max. Depth', binner1: 0, var2: 'Water temperature' },
  },
  {
    key: 'year-mode',
    get title() {
      return t('stats.preset.yearMode.title');
    },
    get detail() {
      return t('stats.preset.yearMode.detail');
    },
    icon: 'chart.bar.fill',
    config: {
      var1: 'Date',
      binner1: 1,
      var2: 'Dive mode',
      chart: { type: 'HistogramStacked', subtype: 'VerticalStacked' },
    },
  },
  {
    key: 'sac-year',
    get title() {
      return t('stats.preset.sacYear.title');
    },
    get detail() {
      return t('stats.preset.sacYear.detail');
    },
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
    get title() {
      return t('stats.preset.sites.title');
    },
    get detail() {
      return t('stats.preset.sites.detail');
    },
    icon: 'mappin.and.ellipse',
    config: {
      var1: 'Dive site',
      chart: { type: 'DiscreteCount', subtype: 'Horizontal' },
      sort: 'Count',
    },
  },
  {
    key: 'people',
    get title() {
      return t('stats.preset.people.title');
    },
    get detail() {
      return t('stats.preset.people.detail');
    },
    icon: 'person.2.fill',
    config: {
      var1: 'People',
      chart: { type: 'DiscreteCount', subtype: 'Horizontal' },
      sort: 'Count',
    },
  },
  {
    key: 'depth-histogram',
    get title() {
      return t('stats.preset.depthHistogram.title');
    },
    get detail() {
      return t('stats.preset.depthHistogram.detail');
    },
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
    key: 'duration-depth',
    get title() {
      return t('stats.preset.durationDepth.title');
    },
    get detail() {
      return t('stats.preset.durationDepth.detail');
    },
    icon: 'timer',
    config: { var1: 'Max. Depth', binner1: 0, var2: 'Duration' },
  },
  {
    key: 'temperature-month',
    get title() {
      return t('stats.preset.temperatureMonth.title');
    },
    get detail() {
      return t('stats.preset.temperatureMonth.detail');
    },
    icon: 'calendar',
    config: {
      var1: 'Month of year',
      var2: 'Water temperature',
      chart: { type: 'DiscreteBox', subtype: 'Box' },
    },
  },
  {
    key: 'gases',
    get title() {
      return t('stats.preset.gases.title');
    },
    get detail() {
      return t('stats.preset.gases.detail');
    },
    icon: 'circle.hexagongrid',
    config: {
      var1: 'Gas type',
      chart: { type: 'Pie', subtype: 'Pie' },
      sort: 'Count',
    },
  },
  {
    key: 'weekday',
    get title() {
      return t('stats.preset.weekday.title');
    },
    get detail() {
      return t('stats.preset.weekday.detail');
    },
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
