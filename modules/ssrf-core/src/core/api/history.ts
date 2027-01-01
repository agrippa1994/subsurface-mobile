// AI-generated (Claude)
// Undo and redo for the logbook, as states of the log rather than inverse operations, so that
// they work for every edit there is and every one still to come. Port of bindings/history.cpp
// and log-state.cpp in what they do, not in how: those keep the log as XML text, and parse it
// to go back. Here a state holds the dives themselves.
//
// A state is a list of the dives, each with the trip it was in, and a copy of the sites, trips
// and settings. Two states share every dive that is the same in both. For that, a dive in a
// state must never change: before an edit changes one, a copy takes its place in all states
// that have it (`keep`), and the dive in the log, no longer in any, is free to change. So
// every screen and function that holds a dive of the log goes on holding the right one, an
// edit costs a copy of the dives it changes, and an undo puts the objects of an earlier state
// back, ids and all, without parsing or calculating anything.
//
// Whether an edit changed anything is decided by what the log would be saved as: by the text
// of the dives it touched, and that around the dives.

import type { HistoryAction, HistoryEntry, HistoryState } from '../../SsrfCore.types';
import { cloneDive } from '../dive';
import { fail } from '../errors';
import { state, DiveSite, DiveTrip, type Device, type Dive, type FilterPreset } from '../model';
import { SampleTable } from '../samples';
import { selectNewestVisibleDive } from '../selection';
import type { Steps } from '../steps';
import { getString, type Args } from './args';
import { EditStep } from './edit-step';
import {
  diveText,
  forgetDiveText,
  freshLogText,
  keptTextLength,
  logText,
  moveDiveText,
  prepareDiveTexts,
  textAroundDives,
} from './log-text';
import { forgetTissues, allowTissueCache } from '../tissue-cache';
import type { Method } from './methods-table';

// The newest changes are what a diver reaches for, and 50 is more than any phone session
// undoes.
const MAX_ENTRIES = 50;
// What the states may hold on top of the log before the oldest entries go. At least one entry
// always stays, so that the last change can always be undone.
const MAX_BYTES = 64 * 1024 * 1024;

// --- States --------------------------------------------------------------------------

/**
 * A dive as it was from one edit to the next. All states that have it share this object, in
 * which the dive of the log is replaced by a copy once that is about to change.
 */
type DiveVersion = { dive: Dive; siteUuid: number };

type LogState = {
  dives: { version: DiveVersion; tripId: number }[];
  // Copies, which nothing changes.
  sites: Omit<DiveSite, 'dives'>[];
  trips: Omit<DiveTrip, 'dives' | 'saved' | 'selected'>[];
  devices: Device[];
  filterPresets: FilterPreset[];
  /** What is saved around the dives, see textAroundDives(). */
  around: string;
};

/** Of the dives in the log, as of the last state taken, and of copies. */
const versionOf = new WeakMap<Dive, DiveVersion>();

const siteUuidOf = (dive: Dive): number => dive.diveSite?.uuid ?? 0;

function newVersion(dive: Dive): DiveVersion {
  const version = { dive, siteUuid: siteUuidOf(dive) };
  versionOf.set(dive, version);
  return version;
}

/** The log as it is. */
function captureLog(): LogState {
  const { dives, sites, trips, devices, filterPresets } = state.log;
  return {
    dives: dives.map((dive) => ({
      version: versionOf.get(dive) ?? newVersion(dive),
      tripId: dive.divetrip?.id ?? 0,
    })),
    sites: sites.map(({ dives: _, ...site }) => site),
    trips: trips.map(({ dives: _, saved: _saved, selected: _selected, ...trip }) => trip),
    devices: devices.map((device) => ({ ...device })),
    filterPresets: [...filterPresets],
    around: textAroundDives(),
  };
}

/** Puts the objects of a state back into the log. */
function restoreLog(goal: LogState): void {
  const staying = new Set(goal.dives.map(({ version }) => version.dive));
  for (const dive of state.log.dives) letGo(dive, staying.has(dive));

  const sites = new Map<number, DiveSite>();
  for (const site of goal.sites) sites.set(site.uuid, Object.assign(new DiveSite(), site));
  const trips = new Map<number, DiveTrip>();
  for (const trip of goal.trips) trips.set(trip.id, Object.assign(new DiveTrip(), trip));

  const { log } = state;
  log.sites = [...sites.values()];
  log.trips = [...trips.values()];
  log.devices = goal.devices.map((device) => ({ ...device }));
  log.filterPresets = [...goal.filterPresets];
  // In the order of the log, so that the dives of a trip are in theirs.
  log.dives = goal.dives.map(({ version: { dive, siteUuid }, tripId }) => {
    dive.diveSite = sites.get(siteUuid) ?? null;
    dive.diveSite?.dives.push(dive);
    dive.divetrip = trips.get(tripId) ?? null;
    dive.divetrip?.dives.push(dive);
    return dive;
  });
  selectNewestVisibleDive();
}

/** Out of the log, a dive keeps nothing of it alive. */
function letGo(dive: Dive, comesBack = false): void {
  dive.diveSite = null;
  dive.divetrip = null;
  // The tests compare the text from before with that of the dive when it comes back.
  if (!comesBack && !verifying) forgetDiveText(dive);
}

function saveTheSame(a: LogState, b: LogState): boolean {
  return (
    a.around === b.around &&
    a.dives.length === b.dives.length &&
    a.dives.every(
      ({ version }, i) =>
        version === b.dives[i].version ||
        (version.siteUuid === b.dives[i].version.siteUuid &&
          diveText(version.dive) === diveText(b.dives[i].version.dive)),
    )
  );
}

/** Whether two dives agree in everything a state is to keep. False is allowed to be wrong. */
function sameContent(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (a instanceof SampleTable && b instanceof SampleTable) return sameSamples(a, b);
  const keys = Object.keys(a) as (keyof typeof a)[];
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => LINKS.has(key) || sameContent(a[key], b[key]))
  );
}

/** What belongs to the log and the screen rather than to the dive. */
const LINKS = new Set(['diveSite', 'divetrip', 'selected', 'hiddenByFilter']);

function sameSamples(a: SampleTable, b: SampleTable): boolean {
  if (a.length !== b.length) return false;
  for (let c = 0; c < a.all.length; c += 1) {
    const x = a.all[c];
    const y = b.all[c];
    if (!x.used && !y.used) continue;
    for (let i = 0; i < a.length; i += 1) if (x.get(i) !== y.get(i)) return false;
  }
  return true;
}

// --- The history ------------------------------------------------------------------------

type Entry = {
  description: HistoryEntry;
  before: LogState;
  after: LogState;
  /** The dives that are in one of the two and not in the other. */
  versions: DiveVersion[];
};

// entries[0, position) can be undone, newest last; entries[position, end) redone.
let entries: Entry[] = [];
let position = 0;
/** The log as it stands, once a change has asked for it. Reads do not change the log. */
let current: LogState | undefined;
/** Of `entries` and `current`, as of their last change. */
let bytes = 0;

let nextSerial = 1;
let revision = 0;
let lastAction: HistoryAction = 'none';
let changed = false;

/** An estimate of what a dive takes that is in a state only. */
function sizeOf({ dive }: DiveVersion): number {
  let size = 1000;
  for (const { samples } of dive.dcs) {
    for (const column of samples.all) if (column.used) size += 4 * samples.length;
  }
  return size + keptTextLength(dive);
}

/**
 * Counts what the history holds, and with `letGoOfOldest` lets entries go until that is within
 * the limits. Only after an edit: then there is nothing to redo.
 */
function count(letGoOfOldest: boolean): void {
  const seen = new Set<DiveVersion>();
  let inLog = 0;
  for (const { version } of current?.dives ?? []) {
    seen.add(version);
    inLog += keptTextLength(version.dive);
  }
  let past = 0;
  // From the newest on, for the oldest to be the ones that do not fit.
  let first = entries.length;
  while (first > 0) {
    let more = 0;
    for (const version of entries[first - 1].versions) {
      if (seen.has(version)) continue;
      seen.add(version);
      more += sizeOf(version);
    }
    const kept = entries.length - first;
    if (letGoOfOldest && (kept >= MAX_ENTRIES || (kept > 0 && past + more > MAX_BYTES))) break;
    past += more;
    first -= 1;
  }
  entries.splice(0, first);
  position -= first;
  bytes = inLog + past;
}

function stateJson(): HistoryState {
  return {
    canUndo: position > 0,
    canRedo: position < entries.length,
    undo: entries[position - 1]?.description ?? null,
    redo: entries[position]?.description ?? null,
    undoDepth: position,
    redoDepth: entries.length - position,
    bytes,
    revision,
    lastAction,
  };
}

function note(action: HistoryAction): void {
  lastAction = action;
  revision += 1;
  changed = true;
}

/** The log as it is, which the history may know already. */
function currentState(): LogState {
  if (!current) {
    current = captureLog();
  } else {
    verify('the log is not what the last edit left');
  }
  return current;
}

function takeStep(back: boolean): {
  entry: HistoryEntry;
  idsKept: boolean;
  state: HistoryState;
} {
  const entry = back ? entries[position - 1] : entries[position];
  if (!entry) fail(back ? 'there is nothing to undo' : 'there is nothing to redo');
  verify('the log is not what the last step left');
  current = back ? entry.before : entry.after;
  restoreLog(current);
  position += back ? -1 : 1;
  count(false);
  note(back ? 'undo' : 'redo');
  verify('a state put back is not what it was');
  return { entry: entry.description, idsKept: true, state: stateJson() };
}

/** Runs an edit, and records it if the log came out different. */
function* record(method: Method & { effect: 'edits' }, args: Args): Steps<unknown> {
  const kind = getString(args, 'historyKind');
  let before: LogState | undefined;
  let counts = { divesBefore: 0, tripsBefore: 0 };
  /** By the dive in the log: its version until now, which has a copy of the dive. */
  const kept = new Map<Dive, DiveVersion>();

  const begin = (): void => {
    if (before) return;
    before = currentState();
    counts = { divesBefore: state.log.dives.length, tripsBefore: state.log.trips.length };
    if (verifying) for (const { version } of before.dives) diveText(version.dive);
  };
  const keep = (dive: Dive): void => {
    const version = versionOf.get(dive);
    // None, if the dive is kept already or was added by this very edit.
    if (!version) return;
    const copy = cloneDive(dive);
    version.dive = copy;
    versionOf.set(copy, version);
    versionOf.delete(dive);
    moveDiveText(dive, copy);
    kept.set(dive, version);
  };
  const step = new EditStep({ begin, keep, keepAll: () => state.log.dives.forEach(keep) });

  // Compared even after a failure: an edit that threw half way has still changed the log, and
  // its undo is the way back. An edit that changes nothing, or a call that failed cleanly,
  // leaves no entry.
  const finish = (): void => {
    if (!before) return;
    for (const dive of state.log.dives) {
      const version = kept.get(dive);
      if (!version) continue;
      // What was made of an earlier edit may have been asked for in between.
      if (version.siteUuid === siteUuidOf(dive) && sameContent(version.dive, dive)) {
        // Not changed after all: the states have the dive of the log again.
        moveDiveText(version.dive, dive);
        version.dive = dive;
        versionOf.set(dive, version);
      }
    }
    const after = captureLog();
    if (!saveTheSame(before, after)) {
      const description = {
        kind: method.name,
        ...counts,
        ...step.facts,
        ...(kind ? { kind } : {}),
        divesAfter: state.log.dives.length,
        tripsAfter: state.log.trips.length,
        serial: nextSerial,
      } as HistoryEntry;
      nextSerial += 1;
      entries.splice(position);
      entries.push({ description, before, after, versions: difference(before, after) });
      position = entries.length;
      note('change');
    }
    const inLog = new Set(after.dives.map(({ version }) => version));
    for (const { version } of before.dives) {
      if (!inLog.has(version)) letGo(version.dive);
    }
    current = after;
    count(true);
    verify(`${method.name} changed what it did not say`);
  };

  try {
    const reply = method.edit(args, step);
    return isSteps(reply) ? yield* reply : reply;
  } finally {
    finish();
  }
}

function difference(a: LogState, b: LogState): DiveVersion[] {
  const inA = new Set(a.dives.map(({ version }) => version));
  const out: DiveVersion[] = [];
  for (const { version } of b.dives) if (!inA.delete(version)) out.push(version);
  return [...out, ...inA];
}

const isSteps = (reply: unknown): reply is Steps<unknown> =>
  typeof (reply as Steps<unknown> | null | undefined)?.next === 'function';

// --- The history's own methods --------------------------------------------------------------

export const historyState = (): HistoryState => stateJson();
export const historyUndo = (): unknown => takeStep(true);
export const historyRedo = (): unknown => takeStep(false);

export function historyClear(): HistoryState {
  entries = [];
  position = 0;
  current = undefined;
  bytes = 0;
  note('clear');
  return stateJson();
}

/**
 * Ahead of the first change, for that not to have to wait. Every dive is written out for the
 * save that follows a change.
 */
export function* historyPrime(): Steps<Record<string, never>> {
  yield* prepareDiveTexts(state.log.dives);
  currentState();
  count(false);
  return {};
}

/** Runs a method, and records any change it makes to the log. */
export function* historyRun(method: Method, args: Args): Steps<unknown> {
  if (method.effect === 'reads') return yield* read(method, args);
  forgetTissues();
  try {
    if (method.effect === 'edits') return yield* record(method, args);
    const reply = method.run(args);
    const result = isSteps(reply) ? yield* reply : reply;
    if (method.effect === 'exchanges') historyClear();
    return result;
  } finally {
    if (method.effect === 'replaces') historyClear();
    forgetTissues();
  }
}

function* read(method: Exclude<Method, { effect: 'edits' }>, args: Args): Steps<unknown> {
  const before = allowTissueCache(true);
  try {
    const reply = method.run(args);
    // What goes on in steps may have an edit in between.
    allowTissueCache(before);
    return isSteps(reply) ? yield* reply : reply;
  } finally {
    allowTissueCache(before);
  }
}

/**
 * The history's state if the call just made changed it, for the reply's envelope: every path
 * that changes the log then updates the screens without saying so.
 */
export function historyTakeChange(): HistoryState | undefined {
  if (!changed) return undefined;
  changed = false;
  return stateJson();
}

// --- Holding an edit to its word --------------------------------------------------------------

let verifying = false;

/**
 * For the tests: after every step, the log is written out in full and compared with what the
 * history takes it for. A dive that an edit changed without saying so, or a state that
 * changed after it was taken, fails the call.
 */
export function verifyHistory(on: boolean): void {
  verifying = on;
}

function verify(problem: string): void {
  if (!verifying || !current) return;
  if (textAroundDives() !== current.around || logText(state.log) !== freshLogText(state.log)) {
    throw new Error(`history: ${problem}`);
  }
}
