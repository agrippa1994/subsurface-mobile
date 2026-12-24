// AI-generated (Claude)
// "What was happening at second N": what the scrubber over the dive profile reads out.

import type { PlotInfo } from './index';
import { plotPressureAt } from './index';
import { dcCeilingMm, gfNowPercent, type ProfileSeries } from './profile-plot';
import { formatDepth, formatPressure, formatTemperature, type Units } from './units';
import { formatDuration } from './duration';
import { t } from '@/i18n';

export type ProfileReadout = {
  sec: number;
  timeText: string;
  depthText: string;
  temperatureText: string | null;
  /** One entry per cylinder, in cylinder order; null where it has no reading. */
  pressures: { cylinder: number; text: string | null }[];
  inDeco: boolean;
  /** The core's calculated ceiling here, or null where there is none. */
  calcCeilingText: string | null;
  /** The dive computer's reported ceiling here, or null where it reported none. */
  dcCeilingText: string | null;
  /** What the dive computer recorded. Null where it recorded nothing. */
  ndlText: string | null;
  /** The dive computer's own time to surface, where it recorded one. */
  ttsText: string | null;
  /**
   * Subsurface's calculation, with the tissues loaded by the earlier dives of
   * the log: in deco it carries a TTS, otherwise an NDL. Null where the core
   * computed neither (above 3m, or a profile from the planner).
   */
  decoCalc: DecoCalc | null;
  /**
   * The same calculation as if the dive had started with clean tissues. Null
   * when nothing loaded them, since it would equal `decoCalc`.
   */
  decoFresh: DecoCalc | null;
  /** Gradient factor at depth, e.g. "62%". Null where the core reported none. */
  gfNowText: string | null;
  /** Gradient factor on surfacing now, e.g. "78%". */
  gfSurfaceText: string | null;
};

/** A calculated NDL or TTS, already formatted. */
export type DecoCalc = { kind: 'ndl' | 'tts'; text: string };

/**
 * The core caps both searches at two hours (MAX_PROFILE_DECO, profile.cpp:38)
 * and reports the cap itself, so a value at the cap means "more than that".
 */
const MAX_PROFILE_DECO_SEC = 7200;

function calcText(sec: number): string {
  return sec >= MAX_PROFILE_DECO_SEC ? '>2:00:00' : formatDuration(sec);
}

/** The NDL or TTS one calculated sample shows, after the core's tooltip (profile.cpp:1355-1375). */
function decoCalc(inDeco: boolean, ndlSec: number, ttsSec: number): DecoCalc | null {
  if (inDeco || ttsSec > 0) {
    return ttsSec > 0 ? { kind: 'tts', text: calcText(ttsSec) } : null;
  }
  return ndlSec > 0 ? { kind: 'ndl', text: calcText(ndlSec) } : null;
}

/** "NDL 12:00" / "TTS 4:00", with an optional prefix such as "fresh". */
export function decoCalcLabel(calc: DecoCalc | null, fresh = false): string | null {
  if (calc === null) {
    return null;
  }
  const name = calc.kind === 'ndl' ? t('profile.readout.ndl') : t('profile.readout.tts');
  return fresh
    ? t('profile.readout.fresh', { name, value: calc.text })
    : t('profile.readout.calc', { name, value: calc.text });
}

/** Index of the plotted sample nearest `sec`, or -1 when there are none. */
export function nearestSampleIndex(pi: PlotInfo, sec: number): number {
  if (pi.entry.length === 0) {
    return -1;
  }
  // The samples are sorted by time, so a binary search is enough - profiles run
  // to a few thousand entries and the scrubber asks on every frame.
  let low = 0;
  let high = pi.entry.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (pi.entry[mid].sec < sec) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  const after = low;
  const before = Math.max(0, low - 1);
  return Math.abs(pi.entry[before].sec - sec) <= Math.abs(pi.entry[after].sec - sec)
    ? before
    : after;
}

/** Everything the scrubber readout shows for the sample nearest `sec`. */
export function readoutAt(
  pi: PlotInfo,
  sec: number,
  units: Units
): ProfileReadout | null {
  const index = nearestSampleIndex(pi, sec);
  if (index < 0) {
    return null;
  }
  const entry = pi.entry[index];
  const fresh = pi.fresh ?? null;

  const pressures: ProfileReadout['pressures'] = [];
  for (let cylinder = 0; cylinder < pi.nrCylinders; cylinder++) {
    const mbar = plotPressureAt(pi, index, cylinder);
    pressures.push({ cylinder, text: mbar > 0 ? formatPressure(mbar, units) : null });
  }

  return {
    sec: entry.sec,
    timeText: formatDuration(entry.sec),
    depthText: formatDepth(entry.depthMm, units),
    temperatureText:
      entry.temperatureMkelvin > 0 ? formatTemperature(entry.temperatureMkelvin, units) : null,
    pressures,
    inDeco: entry.inDeco,
    calcCeilingText: entry.ceilingMm > 0 ? formatDepth(entry.ceilingMm, units) : null,
    dcCeilingText: dcCeilingMm(entry) > 0 ? formatDepth(dcCeilingMm(entry), units) : null,
    ndlText: entry.ndlSec > 0 ? formatDuration(entry.ndlSec) : null,
    ttsText: entry.ttsSec > 0 ? formatDuration(entry.ttsSec) : null,
    decoCalc: decoCalc(entry.inDecoCalc, entry.ndlCalcSec, entry.ttsCalcSec),
    decoFresh: fresh
      ? decoCalc(
          fresh.inDecoCalc[index] ?? false,
          fresh.ndlCalcSec[index] ?? 0,
          fresh.ttsCalcSec[index] ?? 0
        )
      : null,
    gfNowText: entry.currentGf > 0 ? `${Math.round(gfNowPercent(entry))}%` : null,
    gfSurfaceText: entry.surfaceGf > 0 ? `${Math.round(entry.surfaceGf)}%` : null,
  };
}

// --- Readout layout --------------------------------------------------------

/**
 * One field of the scrubber readout. `widest` are the longest strings the field
 * takes anywhere in this dive, so the renderer can reserve that width and the
 * row does not jump about as the values change length; `read` gives the field's
 * text for one sample.
 */
export type ReadoutSlot = {
  key: string;
  widest: string[];
  read: (readout: ProfileReadout) => string;
};

/** Shown in a slot whose quantity has no value at this sample. */
const NO_VALUE = '-';

type Read = (readout: ProfileReadout) => string | null;

/**
 * The readout fields of one dive. A fixed set - a field is in it when the dive
 * has a value for it somewhere - so fields never appear, vanish or reorder
 * while scrubbing. Built once per dive: the widths are measured by formatting
 * every sample with the very readers that fill the field, so they cannot drift
 * from the formatters.
 */
export function readoutLayout(
  pi: PlotInfo,
  units: Units,
  options: Partial<ProfileSeries> = {}
): ReadoutSlot[] {
  const samples = pi.entry.flatMap((entry) => readoutAt(pi, entry.sec, units) ?? []);

  // A slot with several readers (NDL or ceiling) shows the first that has a
  // value, and reserves the width of the longest of each kind.
  const slot = (key: string, ...reads: Read[]): ReadoutSlot => ({
    key,
    widest: reads
      .map((read) =>
        samples.reduce<string>((longest, sample) => {
          const text = read(sample);
          return text !== null && text.length > longest.length ? text : longest;
        }, '')
      )
      .filter((text) => text.length > 0),
    read: (readout) => reads.map((read) => read(readout)).find((text) => text !== null) ?? NO_VALUE,
  });

  const optional = [
    slot('temperature', (r) => r.temperatureText),
    ...Array.from({ length: pi.nrCylinders }, (_, cylinder) =>
      slot(`pressure-${cylinder}`, (r) => r.pressures[cylinder]?.text ?? null)
    ),
    options.showGfNow
      ? slot('gf-now', (r) => (r.gfNowText ? t('profile.readout.gf', { value: r.gfNowText }) : null))
      : null,
    options.showGfSurface
      ? slot('gf-surface', (r) =>
          r.gfSurfaceText ? t('profile.readout.surfaceGf', { value: r.gfSurfaceText }) : null,
        )
      : null,
    // The two ceilings are named apart, as the legend names their curves: the
    // computer's reading against the core's calculation can differ by metres.
    // The computer's NDL and TTS share its slot, since they never coincide
    // with its ceiling; they are marked DC against Subsurface's own below.
    slot(
      'deco',
      ...(options.showDcCeiling
        ? [
            (r: ProfileReadout) =>
              r.dcCeilingText ? t('profile.readout.dcCeiling', { value: r.dcCeilingText }) : null,
          ]
        : []),
      (r) => (!r.inDeco && r.ndlText ? t('profile.readout.dcNdl', { value: r.ndlText }) : null),
      (r) => (r.ttsText ? t('profile.readout.dcTts', { value: r.ttsText }) : null)
    ),
    options.showCalcCeiling
      ? slot('calc-ceiling', (r) =>
          r.calcCeilingText ? t('profile.readout.calcCeiling', { value: r.calcCeilingText }) : null,
        )
      : null,
    // Subsurface's own NDL or TTS, with the earlier dives' nitrogen...
    slot('deco-calc', (r) => decoCalcLabel(r.decoCalc)),
    // ...and as if the diver had started with clean tissues.
    slot('deco-fresh', (r) => decoCalcLabel(r.decoFresh, true)),
  ].filter((candidate): candidate is ReadoutSlot => candidate !== null);

  return [
    slot('time', (r) => r.timeText),
    slot('depth', (r) => r.depthText),
    ...optional.filter((candidate) => candidate.widest.length > 0),
  ];
}
