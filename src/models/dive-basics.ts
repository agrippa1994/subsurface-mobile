// AI-generated (Claude)
// When a dive was, how long and how deep: the part of the dive form a manually added
// dive is made of, and the part of the editor that can correct it.
//
// Pure functions only. Fields are text, as in the other editors: a half-typed number has
// to survive, and a field shows a rendering of the
// value, so a save compares text with text and an untouched field stays untouched by
// construction. 24.38 m shows as "24.4", and re-parsing that would quietly move the dive.
//
// Which fields a dive may change is legacy's rule (mobile-widgets/qmlmanager.cpp):
// date, temperatures and number on any dive, depth and duration only on a manually
// added one, since elsewhere they come from the samples. The bindings refuse the rest.

import type { Dive, DivePatch, DiveSummary, Trip } from './index';
import { parseUnitInput, unitInputText } from './unit-input';
import { celsiusToMkelvin, unitLabel, type Units } from './units';
import { t } from '@/i18n';

/** `manual_dc_name` in core/divecomputer.cpp, which is how the core recognizes one. */
export const MANUAL_DC_MODEL = 'manually added dive';
/** `planner_dc_name` there: the same for a plan. */
export const PLANNED_DC_MODEL = 'planned dive';

export function isManualDive(dive: Pick<DiveSummary, 'dcModel'>): boolean {
  return dive.dcModel === MANUAL_DC_MODEL;
}

// The bindings' limits (dive-edit.cpp), said here first so that they can be said in words.
export const MIN_DEPTH_MM = 1000;
export const MAX_DEPTH_MM = 500000;
export const MAX_DURATION_SEC = 24 * 3600;
export const MIN_WATER_TEMP_MKELVIN = celsiusToMkelvin(-5);
export const MAX_WATER_TEMP_MKELVIN = celsiusToMkelvin(50);
export const MIN_AIR_TEMP_MKELVIN = celsiusToMkelvin(-70);
export const MAX_AIR_TEMP_MKELVIN = celsiusToMkelvin(70);
/** The core's date parser gives 0 for any year past 2029 (`utc_mktime`). */
export const MAX_WHEN = 1893456000;
/** A day ahead, since a diver's phone can be on a different time from the dive's. */
const FUTURE_SLACK_SEC = 24 * 3600;

// --- Duration ----------------------------------------------------------------

/**
 * What a diver types for a duration, as legacy's `checkDuration` takes it: "45" is
 * minutes, "1:05" is an hour and five minutes, "1:05:30" has seconds, and "45 min",
 * "1 h 5 min" and "1h" say so. Undefined for empty, null for anything else.
 */
export function parseDurationInput(text: string): number | null | undefined {
  const trimmed = text.trim().toLowerCase();
  if (trimmed === '') {
    return undefined;
  }
  let match = /^(\d+)$/.exec(trimmed) ?? /^(\d+)\s*min$/.exec(trimmed);
  if (match) {
    return Number(match[1]) * 60;
  }
  match = /^(\d+):(\d{2})(?::(\d{1,2}))?$/.exec(trimmed);
  if (match) {
    const [minutes, seconds] = [Number(match[2]), Number(match[3] ?? 0)];
    return minutes < 60 && seconds < 60 ? Number(match[1]) * 3600 + minutes * 60 + seconds : null;
  }
  match = /^(\d+)\s*h(?:\s*(\d+)\s*min)?$/.exec(trimmed);
  if (match) {
    return Number(match[1]) * 3600 + Number(match[2] ?? 0) * 60;
  }
  return null;
}

/** Minutes, as most dives are; h:mm:ss when there are seconds to keep. */
export function formatDurationInput(seconds: number): string {
  if (seconds <= 0) {
    return '';
  }
  if (seconds % 60 === 0) {
    return String(seconds / 60);
  }
  const hours = Math.floor(seconds / 3600);
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  return `${hours}:${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

// --- The fields --------------------------------------------------------------

/** What the form holds: the date, and a text for each figure. */
export type DiveBasicsDraft = {
  when: number;
  durationText: string;
  maxDepthText: string;
  meanDepthText: string;
  airTempText: string;
  waterTempText: string;
  numberText: string;
};

/** A figure read out of its text: undefined for empty, null for anything unreadable. */
type Parsed = number | null | undefined;

/** One figure: where it is on a dive, how it is shown and read, and what is wrong with it. */
type Figure = {
  text: Exclude<keyof DiveBasicsDraft, 'when'>;
  /** Its name on a dive, which is its name in a patch. */
  raw: 'durationSec' | 'maxDepthMm' | 'meanDepthMm' | 'airTempMkelvin' | 'waterTempMkelvin' | 'number';
  /** Only on a manual dive the diver's to set; on others it comes from the samples. */
  ofProfile: boolean;
  shown: (raw: number, units: Units) => string;
  parse: (text: string, units: Units) => Parsed;
  problem: (value: Parsed, units: Units, draft: DiveBasicsDraft) => string | undefined;
};

/** The date and the figures of a dive, and what says whether they can be changed. */
export type BasicsOfDive = Pick<Dive, 'when' | 'dcModel' | Figure['raw']>;

/** A manual dive nobody has filled in: what a new one is told apart from. */
export const BLANK_BASICS: BasicsOfDive = {
  when: 0,
  dcModel: MANUAL_DC_MODEL,
  durationSec: 0,
  maxDepthMm: 0,
  meanDepthMm: 0,
  airTempMkelvin: 0,
  waterTempMkelvin: 0,
  number: 0,
};

const depth = (text: Figure['text'], raw: Figure['raw'], problem: Figure['problem']): Figure => ({
  text,
  raw,
  ofProfile: true,
  shown: (value, units) => unitInputText('depth', value, units),
  parse: (value, units) => parseUnitInput('depth', value, units),
  problem,
});

const temperature = (
  text: Figure['text'],
  raw: Figure['raw'],
  min: number,
  max: number,
): Figure => ({
  text,
  raw,
  ofProfile: false,
  shown: (value, units) => unitInputText('temperature', value, units),
  parse: (value, units) => parseUnitInput('temperature', value, units),
  problem: (value, units) => {
    if (value === undefined) {
      return undefined;
    }
    if (value === null) {
      return t('diveBasics.temperature.invalid');
    }
    return value < min || value > max
      ? t('diveBasics.temperature.range', {
          min: unitInputText('temperature', min, units),
          max: unitInputText('temperature', max, units),
          unit: unitLabel('temperature', units),
        })
      : undefined;
  },
});

const FIGURES: readonly Figure[] = [
  {
    text: 'durationText',
    raw: 'durationSec',
    ofProfile: true,
    shown: formatDurationInput,
    parse: parseDurationInput,
    problem: (seconds) => {
      if (seconds === undefined) {
        return t('diveBasics.duration.missing');
      }
      if (seconds === null) {
        return t('diveBasics.duration.invalid');
      }
      if (seconds < 1) {
        return t('diveBasics.duration.tooShort');
      }
      return seconds > MAX_DURATION_SEC ? t('diveBasics.duration.tooLong') : undefined;
    },
  },
  depth('maxDepthText', 'maxDepthMm', (mm, units) => {
    if (mm === undefined) {
      return t('diveBasics.depth.missing');
    }
    return mm === null || mm < MIN_DEPTH_MM || mm > MAX_DEPTH_MM
      ? t('diveBasics.depth.range', {
          min: unitInputText('depth', MIN_DEPTH_MM, units),
          max: unitInputText('depth', MAX_DEPTH_MM, units),
          unit: unitLabel('depth', units),
        })
      : undefined;
  }),
  depth('meanDepthText', 'meanDepthMm', (mean, units, draft) => {
    if (mean === null) {
      return t('diveBasics.meanDepth.invalid');
    }
    const max = parseUnitInput('depth', draft.maxDepthText, units);
    if (typeof mean !== 'number' || typeof max !== 'number') {
      return undefined;
    }
    if (mean >= max) {
      return t('diveBasics.meanDepth.tooDeep');
    }
    // `fake_dc` would quietly put a figure of its own in place of this one.
    return mean < max / 10 ? t('diveBasics.meanDepth.tooShallow') : undefined;
  }),
  temperature('airTempText', 'airTempMkelvin', MIN_AIR_TEMP_MKELVIN, MAX_AIR_TEMP_MKELVIN),
  temperature('waterTempText', 'waterTempMkelvin', MIN_WATER_TEMP_MKELVIN, MAX_WATER_TEMP_MKELVIN),
  {
    text: 'numberText',
    raw: 'number',
    ofProfile: false,
    shown: (number) => (number > 0 ? String(number) : ''),
    parse: (text) => {
      const digits = text.trim();
      return digits === '' ? undefined : /^\d+$/.test(digits) ? Number(digits) : null;
    },
    problem: (number) => (number === null ? t('diveBasics.number.invalid') : undefined),
  },
];

/** The figures that are the diver's to set. */
const settable = (profileEditable: boolean) =>
  FIGURES.filter((figure) => profileEditable || !figure.ofProfile);

// --- The draft ---------------------------------------------------------------

export function diveBasicsDraftFrom(dive: BasicsOfDive, units: Units): DiveBasicsDraft {
  const texts = FIGURES.map(({ text, raw, shown }) => [text, shown(dive[raw], units)]);
  return { when: dive.when, ...(Object.fromEntries(texts) as Record<Figure['text'], string>) };
}

export type DiveBasicsErrors = Partial<Record<keyof DiveBasicsDraft, string>>;

export type DiveBasicsRules = {
  /** Depth and duration are the diver's to set: required, and checked. */
  profileEditable: boolean;
  /** A plan is dated ahead on purpose. */
  allowFuture: boolean;
  /** `nowWhen()`. */
  now: number;
  /** The draft as it opened: what was there already is not the diver's mistake. */
  seed?: DiveBasicsDraft;
};

/** What may change on a dive that is there already. */
export function rulesForDive(dive: Dive, units: Units, now: number): DiveBasicsRules {
  return {
    profileEditable: isManualDive(dive),
    allowFuture: dive.planned,
    now,
    seed: diveBasicsDraftFrom(dive, units),
  };
}

function dateProblem(when: number, { now, allowFuture }: DiveBasicsRules): string | undefined {
  if (when >= MAX_WHEN) {
    return t('diveBasics.when.tooLate');
  }
  if (when <= 0) {
    return t('diveBasics.when.tooEarly');
  }
  return !allowFuture && when > now + FUTURE_SLACK_SEC ? t('diveBasics.when.future') : undefined;
}

/** What is wrong, per field. Empty when the draft can be saved. */
export function validateDiveBasics(
  draft: DiveBasicsDraft,
  units: Units,
  rules: DiveBasicsRules,
): DiveBasicsErrors {
  const errors: DiveBasicsErrors = {};
  const check = (key: keyof DiveBasicsDraft, problem: () => string | undefined) => {
    const found = draft[key] === rules.seed?.[key] ? undefined : problem();
    if (found !== undefined) {
      errors[key] = found;
    }
  };
  check('when', () => dateProblem(draft.when, rules));
  for (const { text, parse, problem } of settable(rules.profileEditable)) {
    check(text, () => problem(parse(draft[text], units), units, draft));
  }
  return errors;
}

/**
 * The smallest patch for these fields. A figure left empty is cleared. A new depth or
 * duration with the average left as it was sends no average, and the core drops it for a
 * new one (`EditDepth`): that average described the old profile.
 */
export function buildDiveBasicsPatch(
  dive: BasicsOfDive,
  draft: DiveBasicsDraft,
  units: Units,
): DivePatch {
  const seed = diveBasicsDraftFrom(dive, units);
  const patch: DivePatch = draft.when === seed.when ? {} : { when: draft.when };
  for (const { text, raw, parse } of settable(isManualDive(dive))) {
    if (draft[text].trim() !== seed[text]) {
      patch[raw] = parse(draft[text], units) ?? 0;
    }
  }
  return patch;
}

// --- What a date runs into ---------------------------------------------------

/**
 * The dives the time span overlaps. They are told about rather than refused: two
 * computers on one dive, or a clock that was wrong, are both real.
 */
export function overlappingDives<T extends Pick<DiveSummary, 'id' | 'when' | 'durationSec'>>(
  dives: readonly T[],
  when: number,
  durationSec: number,
  selfId?: number,
): T[] {
  return dives.filter(
    (dive) =>
      dive.id !== selfId && dive.when < when + durationSec && when < dive.when + dive.durationSec,
  );
}

/** The trip whose dates the time falls between, if any. */
export function tripAround(trips: readonly Trip[], when: number): Trip | undefined {
  return trips.find((trip) => trip.when <= when && when <= trip.lastDiveWhen);
}

/**
 * The core numbers a new dive only at the end of the log; before that it has none,
 * rather than renumber what is already there (`get_dive_nr_at_idx`).
 */
export function staysUnnumbered(
  dives: readonly Pick<DiveSummary, 'when'>[],
  when: number,
): boolean {
  return dives.some((dive) => dive.when > when);
}

/** Notes under the date. Warnings only: none of them stops a save. */
export function dateNotes(input: {
  dives: readonly Pick<DiveSummary, 'id' | 'when' | 'durationSec' | 'number' | 'siteName'>[];
  trips: readonly Trip[];
  when: number;
  durationSec: number;
  /** Set when editing: the dive itself, its trip, and whether the date moved. */
  dive?: Pick<DiveSummary, 'id' | 'when' | 'tripId' | 'tripLocation'>;
}): string[] {
  const { dives, trips, when, durationSec, dive } = input;
  if (dive && dive.when === when) {
    return [];
  }
  const notes: string[] = [];
  const [first, ...others] = overlappingDives(dives, when, durationSec, dive?.id);
  if (first) {
    const name =
      first.number > 0
        ? t('diveBasics.notes.diveNumber', { number: first.number })
        : first.siteName.trim() || t('diveBasics.notes.anotherDive');
    notes.push(
      others.length > 0
        ? t('diveBasics.notes.overlapsMore', { name, count: others.length })
        : t('diveBasics.notes.overlaps', { name }),
    );
  }
  if (dive) {
    if (dive.tripId !== 0) {
      notes.push(
        dive.tripLocation.trim()
          ? t('diveBasics.notes.staysInTrip', { trip: dive.tripLocation.trim() })
          : t('diveBasics.notes.staysInItsTrip'),
      );
    }
    return notes;
  }
  const trip = tripAround(trips, when);
  if (trip) {
    notes.push(
      trip.location.trim()
        ? t('diveBasics.notes.withinTrip', { trip: trip.location.trim() })
        : t('diveBasics.notes.withinATrip'),
    );
  }
  if (staysUnnumbered(dives, when)) {
    notes.push(t('diveBasics.notes.noNumber'));
  }
  return notes;
}
