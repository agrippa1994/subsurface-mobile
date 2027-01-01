// AI-generated (Claude)
// "NDL / Deco time" of stats/statsvariables.cpp: how close a dive came to decompression, or
// how long it was in it.

import { DiveMode } from '../gas';
import type { Dive, DiveComputer } from '../model';
import { scaleBinner } from './binners';

/** Seconds. `minNdl` is Infinity if none was recorded. */
type DecoOfComputer = { everInDeco: boolean; minNdl: number; totalDeco: number };

function decoOf(dc: DiveComputer): DecoOfComputer | undefined {
  const { time, ndl, inDeco, length } = dc.samples;
  if (dc.divemode === DiveMode.FREEDIVE || (!ndl.used && !inDeco.used)) return undefined;
  const deco = { everInDeco: false, minNdl: Infinity, totalDeco: 0 };
  let previousTime = 0;
  let previousInDeco = false;
  for (let i = 0; i < length; i += 1) {
    const now = time.get(i);
    const limit = ndl.get(i);
    // 0 counts: the boundary itself.
    if (limit >= 0 && limit < deco.minNdl) deco.minNdl = limit;
    if (previousInDeco) deco.totalDeco += now - previousTime;
    previousInDeco = inDeco.get(i) !== 0;
    if (previousInDeco) deco.everInDeco = true;
    previousTime = now;
  }
  return deco.everInDeco || deco.minNdl !== Infinity ? deco : undefined;
}

/** The more conservative: the longer deco, or else the shorter no-decompression limit. */
function isStricter(a: DecoOfComputer, b: DecoOfComputer): boolean {
  if (a.everInDeco) return !b.everInDeco || a.totalDeco > b.totalDeco;
  return !b.everInDeco && a.minNdl < b.minNdl;
}

/**
 * Minutes: the time in decompression, or below zero the least no-decompression limit, by the
 * most conservative computer. NaN without either, as for a freedive.
 */
export function ndlDecoMinutes(dive: Dive): number {
  let strictest: DecoOfComputer | undefined;
  for (const dc of dive.dcs) {
    const deco = decoOf(dc);
    if (deco && (!strictest || isStricter(deco, strictest))) strictest = deco;
  }
  if (!strictest) return NaN;
  return strictest.everInDeco ? strictest.totalDeco / 60.0 : 0 - strictest.minNdl / 60.0;
}

// The lower bounds of the bins, in minutes. Every fourth is the one whose tick is kept when
// there is no room for all.
const BOUNDARIES = [
  -120, -90, -60, -30, -20, -10, -5, -2, 0, 2, 5, 10, 20, 30, 60, 90, 120,
] as const;
const LAST = BOUNDARIES.length - 1;

function formatBoundary(bin: number): string {
  const minutes = BOUNDARIES[bin];
  return minutes < 0 ? `NDL ${-minutes}` : `Deco ${minutes}`;
}

function formatBin(bin: number): string {
  // The first and the last are open.
  if (bin === 0 || bin === LAST) return `${formatBoundary(bin)}+`;
  const from = BOUNDARIES[bin];
  const to = BOUNDARIES[bin + 1];
  return from < 0 ? `NDL ${Math.abs(to)}–${-from}` : `Deco ${from}–${to}`;
}

export const ndlDecoBinner = scaleBinner({
  name: 'NDL / Deco bins',
  unitSymbol: 'min',
  binOf: (dive) => {
    const minutes = ndlDecoMinutes(dive);
    if (Number.isNaN(minutes)) return undefined;
    const above = BOUNDARIES.findIndex((boundary) => boundary > minutes);
    return above < 0 ? LAST : Math.max(above - 1, 0);
  },
  format: formatBin,
  // The label says it already.
  formatWithUnit: formatBin,
  lowerBound: (bin) => BOUNDARIES[bin],
  upperBound: (bin) => (bin < LAST ? BOUNDARIES[bin + 1] : BOUNDARIES[LAST] + 30),
  formatLowerBound: (bin) => (bin === 0 ? formatBin(bin) : formatBoundary(bin)),
  formatUpperBound: (bin) => (bin < LAST ? formatBoundary(bin + 1) : formatBin(bin)),
  preferBin: (bin) => bin % 4 === 0,
});
