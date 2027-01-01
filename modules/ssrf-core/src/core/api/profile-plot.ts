// AI-generated (Claude)
// Port of bindings/profile-plot.cpp: the profile of one dive computer, and which profiles
// have changed.

import { endtime } from '../dive';
import { fail } from '../errors';
import { state, type Dive } from '../model';
import { withPrefs } from '../prefs';
import { createPlotInfoNew, replayDeco } from '../profile';
import { getInt, requireDive, type Args } from './args';
import { Fnv1a } from './fnv1a';
import { applyGradientFactors } from './gradient-factors';
import { plotInfoToJson } from './marshal';

/** How long after a dive the next one starts with its nitrogen: initDecompression(). */
const RESIDUAL_LIMIT_SEC = 48 * 60 * 60;

/**
 * The surface interval initDecompression() would return for `d`, without replaying any
 * tissues: the time since the end of the closest earlier dive, in the same trip if `d` has
 * one, or 48 h if there is none. Dives further back load the tissues but do not change it.
 * Negative if the dives overlap.
 */
function surfaceIntervalBefore(d: Dive): number {
  let prev: Dive | undefined;
  for (const p of state.log.dives) {
    if (p === d || p.when >= d.when) continue;
    if (d.divetrip && p.divetrip !== d.divetrip) continue;
    if (!prev || p.when > prev.when) prev = p;
  }
  if (!prev) return RESIDUAL_LIMIT_SEC;
  return Math.min(d.when - endtime(prev), RESIDUAL_LIMIT_SEC);
}

/** Null for a dive that no earlier one left nitrogen for. */
export const residualInterval = (surfaceIntervalSec: number): number | null =>
  surfaceIntervalSec >= 0 && surfaceIntervalSec < RESIDUAL_LIMIT_SEC ? surfaceIntervalSec : null;

export function getProfile(args: Args) {
  const d = requireDive(args);
  const dcIndex = getInt(args, 'dcIndex', 0);
  // getDc() would answer with another computer.
  if (dcIndex < 0 || dcIndex >= d.dcs.length) fail(`dive ${d.id} has no divecomputer ${dcIndex}`);
  const dc = d.dcs[dcIndex];
  applyGradientFactors(args);

  // With the core's own NDL and TTS, which it leaves out unless told otherwise.
  return withPrefs({ calcndltts: true }, () => {
    const pi = createPlotInfoNew(d, dc, null);
    // For them it writes two hours over the computer's own NDL near the surface.
    pi.ndl.set(pi.recordedNdl);
    const plot = plotInfoToJson(pi);

    // Only a dive that starts with nitrogen gets the comparison with one that does not.
    const surfaceIntervalSec = residualInterval(surfaceIntervalBefore(d));
    if (surfaceIntervalSec === null) return { ...plot, surfaceIntervalSec, fresh: null };
    replayDeco(pi, d, dc, []);
    const fresh = {
      ndlCalcSec: Array.from(pi.ndlCalc.subarray(0, pi.nr)),
      ttsCalcSec: Array.from(pi.ttsCalc.subarray(0, pi.nr)),
      inDecoCalc: Array.from(pi.inDecoCalc.subarray(0, pi.nr), (value) => value !== 0),
    };
    return { ...plot, surfaceIntervalSec, fresh };
  });
}

/**
 * One hash per dive of what the depth, temperature and heart rate of its profile are plotted
 * from, so that a caller can tell which profiles are worth computing again. All computers
 * count, since they all set where the plot ends, and the events, each of which is a point.
 * Deco, and all a profile knows of other dives, is not in it.
 */
export function listSampleHashes(): { id: number; hash: string }[] {
  return state.log.dives.map((d) => {
    const hash = new Fnv1a();
    for (const { samples, events } of d.dcs) {
      const { time, depth, temperature, heartbeat } = samples;
      hash.add(samples.length);
      for (let i = 0; i < samples.length; i += 1) {
        hash.add(time.get(i));
        hash.add(depth.get(i));
        hash.add(temperature.get(i));
        hash.add(heartbeat.get(i));
      }
      hash.add(events.length);
      for (const event of events) hash.add(event.time);
    }
    return { id: d.id, hash: hash.toString() };
  });
}
