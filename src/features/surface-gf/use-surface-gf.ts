// AI-generated (Claude)
// Everything the surface GF card and timeline read: the ambient pressure (and
// where it came from), the core's series on the phone's clock, and "now".
//
// Now ticks every 30 seconds and on every return to the foreground, so the card
// counts down without a pull to refresh. The detail screen can pin it to
// another instant ("as of") to look at an old log as if the dive were today.
import { useEffect, useMemo, useState } from 'react';

import { useBarometer } from './use-barometer';
import { useOnForeground } from '@/hooks/use-on-foreground';
import { surfacePressureAt } from '@/lib/calculators';
import { latestDive } from '@/models/dive-list';
import { resolveAmbient, type Ambient, type BarometerState } from '@/models/surface-gf-pressure';
import {
  surfaceGfCard,
  toTimeline,
  type SurfaceGfCard,
  type SurfaceGfTimeline,
} from '@/models/surface-gf';
import { instantOf } from '@/models/wall-clock';
import { useDives } from '@/queries/logbook';
import { useGradientFactors } from '@/queries/settings';
import { useSurfaceGfSeries, useSurfaceGfSettings } from '@/queries/surface-gf';

const TICK_MS = 30_000;
/** The longest series the core computes; a dive further back is clean. */
const SERIES_MAX_MS = 72 * 3600_000;

/** The wall clock, re-read every 30 s and when the app comes back. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  useOnForeground(() => setNow(Date.now()));
  return now;
}

export type SurfaceGfState = {
  ambient: Ambient;
  barometer: BarometerState;
  timeline: SurfaceGfTimeline | null;
  isPending: boolean;
  error: Error | null;
  /** The real wall clock. */
  now: number;
  /** The instant everything is shown for: `now`, or the "as of" override. */
  asOf: number;
  gfHigh: number;
};

export function useSurfaceGf({
  diveId = null,
  asOfMs = null,
  skipStale = false,
}: {
  /** The dive the surface interval follows; null for the latest. */
  diveId?: number | null;
  /** Show everything as of this instant instead of now. */
  asOfMs?: number | null;
  /** For the latest dive as of now: not asked for if it ended longer ago than any series reaches. */
  skipStale?: boolean;
} = {}): SurfaceGfState {
  const settings = useSurfaceGfSettings();
  const gf = useGradientFactors();
  const now = useNow();
  const asOf = asOfMs ?? now;

  const dives = useDives().data;
  const latest = useMemo(() => (dives ? latestDive(dives) : null), [dives]);
  const stale =
    skipStale &&
    latest !== null &&
    now - instantOf(latest.when + latest.durationSec) > SERIES_MAX_MS;
  const reference = stale ? null : (diveId ?? latest?.id ?? null);

  // Only listened to when there is a series to compute: on iOS the first read
  // asks for Motion & Fitness access, which must not pop up over a dive list
  // whose last dive is weeks old.
  const barometer = useBarometer(settings.pressureSource === 'barometer' && reference !== null);
  const altitudeMbar = useMemo(
    () => (settings.altitudeMm > 0 ? surfacePressureAt(settings.altitudeMm) : null),
    [settings.altitudeMm],
  );
  const ambient = useMemo(
    () => resolveAmbient(settings.pressureSource, altitudeMbar, barometer),
    [settings.pressureSource, altitudeMbar, barometer],
  );

  const query = useSurfaceGfSeries(reference, gf, ambient.mbar);
  const timeline = useMemo(
    () => (query.data && reference !== null ? toTimeline(query.data) : null),
    [query.data, reference],
  );

  return {
    ambient,
    barometer,
    timeline,
    isPending: reference !== null && query.isPending,
    error: query.error,
    now,
    asOf,
    gfHigh: gf.gfHigh,
  };
}

/**
 * The card at the top of the dive list: the live surface GF after the latest dive, until the
 * tissues are clean. A latest dive further back than any series reaches is not even computed.
 */
export function useSurfaceGfCard(): SurfaceGfCard | null {
  const { timeline, now, gfHigh } = useSurfaceGf({ skipStale: true });
  const { plannedEntryMs } = useSurfaceGfSettings();
  return useMemo(
    () => (timeline ? surfaceGfCard(timeline, now, { gfHigh, plannedEntryMs }) : null),
    [timeline, now, gfHigh, plannedEntryMs],
  );
}
