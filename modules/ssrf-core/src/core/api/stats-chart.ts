// AI-generated (Claude)
// Configurable statistics: port of bindings/stats-chart.cpp, which is what the desktop's
// stats/statsview.cpp does, minus the drawing.
//
// stats/statsstate.ts decides what can be combined with what, stats/statsvariables.ts holds
// the variables and their binners, and stats-plot.ts turns a state into bins, axes and items.
//
// Nothing is kept between calls. The configuration is the JSON the app persists, and a call
// rebuilds the state from it, the way the desktop's would have got there.

import type { StatsChartResult } from '../../types/stats-chart';
import type { Dive } from '../model';
import { SI_UNITS, withPrefs } from '../prefs';
import { getBool } from './args';
import { unitsFromJson } from './marshal';
import {
  applyStatsChange,
  isObject,
  statsConfigJson,
  statsOptionsJson,
  statsStateFrom,
} from './stats-config';
import { plotStatsChart } from './stats-plot';

/** What the configuration and a change to it now allow, with the chart over `dives`. */
export function statsChart(
  args: Record<string, unknown>,
  dives: readonly Dive[],
): StatsChartResult {
  // The binners and every symbol read prefs.units, and the app keeps its units in its own
  // settings.
  const units =
    args.units === undefined ? { ...SI_UNITS } : unitsFromJson(args.units as never, SI_UNITS);
  return withPrefs({ units }, () => {
    const state = statsStateFrom(args.config);
    if (isObject(args.change)) applyStatsChange(state, args.change);
    return {
      config: statsConfigJson(state),
      options: statsOptionsJson(state),
      dives: dives.length,
      ...(getBool(args, 'plot', true) ? { chart: plotStatsChart(state, dives) } : {}),
    };
  });
}
