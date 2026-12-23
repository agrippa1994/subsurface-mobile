// AI-generated (Claude)
// What the widgets show, read out of the logbook that is loaded.

import { getProfile } from '../../modules/ssrf-core/src';
import { recordProblem } from '@/lib/diagnostics';
import type { DiveSummary, GradientFactors, PlotEntry, Units } from '@/models';
import { buildWidgetSnapshot, latestDive, type WidgetSnapshot } from '@/models/widgets';

export function widgetSnapshot(
  dives: DiveSummary[],
  units: Units,
  gf: GradientFactors,
  url: (path: string) => string,
): WidgetSnapshot {
  const now = Date.now();
  return buildWidgetSnapshot({
    dives,
    lastProfile: profileOf(latestDive(dives), gf),
    units,
    now,
    timezoneOffsetMinutes: new Date(now).getTimezoneOffset(),
    links: { url },
  });
}

function profileOf(dive: DiveSummary | undefined, gf: GradientFactors): PlotEntry[] | null {
  try {
    return dive ? getProfile(dive.id, 0, gf).entry : null;
  } catch (error) {
    // The widget shows the dive without its profile rather than not at all.
    recordProblem('widget profile', error);
    return null;
  }
}
