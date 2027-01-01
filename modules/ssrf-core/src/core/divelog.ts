// AI-generated (Claude)
// Port of core/divelog.cpp: taking dives out of a log, and bringing those of another one in.

import { addToDeviceTable, deviceExists } from './device';
import { endtime } from './dive';
import { isDcManuallyAddedDive } from './divecomputer';
import {
  compDives,
  diveLessThan,
  fixupDive,
  mergeTwoDives,
  pullDive,
  putDive,
  sortDiveTable,
  tryToMerge,
} from './divelist';
import { addDiveToSite, unregisterDiveFromDiveSite } from './divesite';
import { getSameSite, putSite, registerSite } from './divesitetable';
import { reportInfo } from './errors';
import { type Device, Dive, type DiveLog, type DiveSite, type DiveTrip, state } from './model';
import { lowerBound } from './numeric';
import { saveOneDive } from './save-xml';
import { selection, selectNewestVisibleDive, selectSingleDive } from './selection';
import { runSteps, type Steps } from './steps';
import {
  addDiveToTrip,
  createTripFromDive,
  getDivesToAutogroup,
  pullTrip,
  putTrip,
  sortTrips,
  tripsOverlap,
  unregisterDiveFromTrip,
} from './trip';

/** `import_flags`, to be combined with `|`. */
export enum ImportFlags {
  /** Where two dives are merged the new one wins. */
  PREFER_IMPORTED = 1,
  IS_DOWNLOADED = 2,
  /** Also merges into trips that the user made. */
  MERGE_ALL_TRIPS = 4,
  /** Dives without a trip go into a new one. */
  ADD_TO_NEW_TRIP = 8,
}

// --- Removing ------------------------------------------------------------------------

/** Takes the dive out of its trip, which goes too if it is empty, and its dive site. */
export function deleteSingleDive(log: DiveLog, index: number): void {
  if (index < 0 || index >= log.dives.length) {
    reportInfo(`Warning: deleting non-existing dive with index ${index}`);
    return;
  }
  const dive = log.dives[index];
  const trip = unregisterDiveFromTrip(dive);
  if (trip) {
    // Without its first dive a trip can be a later one.
    sortTrips(log.trips);
    if (trip.dives.length === 0) pullTrip(log.trips, trip);
  }
  unregisterDiveFromDiveSite(dive);
  log.dives.splice(index, 1);
}

export function deleteMultipleDives(log: DiveLog, dives: readonly Dive[]): void {
  for (const dive of dives) {
    // First, as the trip has a say in where the dive is in the table.
    pullDive(log.dives, dive);
    const trip = unregisterDiveFromTrip(dive);
    if (trip && trip.dives.length === 0) pullTrip(log.trips, trip);
    unregisterDiveFromDiveSite(dive);
  }
  sortTrips(log.trips);
}

export function clearLog(log: DiveLog): void {
  log.dives = [];
  log.sites = [];
  log.trips = [];
  log.devices = [];
  log.filterPresets = [];
}

// --- After loading ---------------------------------------------------------------------

/** Puts the dives without a trip into trips, if the log asks for it. */
function autogroupDives(log: DiveLog): void {
  if (!log.autogroup) return;
  for (const { from, to, trip, created } of getDivesToAutogroup(log.dives)) {
    for (let i = from; i < to; i += 1) addDiveToTrip(trip, log.dives[i]);
    if (created) putTrip(log.trips, trip);
  }
  sortTrips(log.trips);
}

/** Once a file is read: sorts, groups and selects. */
export function* processLoadedDivesSteps(log: DiveLog): Steps<void> {
  sortDiveTable(log.dives);
  sortTrips(log.trips);
  yield;
  autogroupDives(log);
  selectNewestVisibleDive();
}

export const processLoadedDives = (log: DiveLog): void => runSteps(processLoadedDivesSteps(log));

// --- Importing -----------------------------------------------------------------------------

/** What an import changes. The dives know their trip and site, but these not the dives yet. */
export type ImportResult = {
  divesToAdd: Dive[];
  /** Of the log, replaced by a merged one. */
  divesToRemove: Dive[];
  tripsToAdd: DiveTrip[];
  sitesToAdd: DiveSite[];
  devicesToAdd: Device[];
};

/** The state of an import. */
type Import = ImportResult & {
  log: DiveLog;
  from: DiveLog;
  preferImported: boolean;
  /** A new dive came before the last one of the log. */
  sequenceChanged: boolean;
  /** How many of divesToAdd are merged ones. */
  merged: number;
};

/** Merges the dives of a freshly read log that are the same dive. None is in the app's log. */
function* mergeImportedDives(dives: Dive[]): Steps<void> {
  let i = 1;
  while (i < dives.length) {
    const prev = dives[i - 1];
    const dive = dives[i];
    // Without a duration it may be only a position.
    const apart = prev.duration && dive.duration && endtime(prev) < dive.when;
    const merged = apart ? null : tryToMerge(dives, prev, dive, false);
    if (!merged) {
      i += 1;
      continue;
    }
    yield;

    const site = merged.diveSite;
    if (site) {
      merged.diveSite = null;
      addDiveToSite(site, merged);
    }
    for (const old of [prev, dive]) {
      unregisterDiveFromDiveSite(old);
      unregisterDiveFromTrip(old);
    }
    // The next one is tried with the merged dive.
    dives.splice(i - 1, 2, merged);
  }
}

const isAfterLast = (log: DiveLog, dive: Dive): boolean =>
  log.dives.length === 0 || diveLessThan(log.dives[log.dives.length - 1], dive);

/**
 * Whether a file would have the same of both. Merging makes a new dive also if there was
 * nothing new, and an undo step of that would be a surprise.
 */
function samePersistentDive(a: Dive, b: Dive): boolean {
  // These are worked out anew on import.
  const text = (dive: Dive): string =>
    saveOneDive(
      Object.assign(Object.create(Dive.prototype) as Dive, dive, { sac: 0, otu: 0, maxcns: 0 }),
      false,
    );
  return text(a) === text(b);
}

/** Adds a dive of the import that is none of the log's. */
function addNewDive(work: Import, dive: Dive): void {
  if (!isAfterLast(work.log, dive)) work.sequenceChanged = true;
  putDive(work.divesToAdd, dive);
}

/** Replaces a dive of the log by what came of merging it. */
function replaceDive(work: Import, old: Dive, merged: Dive): void {
  merged.divetrip = old.divetrip;
  const index = lowerBound(work.divesToRemove, (other) => compDives(other, old));
  work.divesToRemove.splice(index, 0, old);
  putDive(work.divesToAdd, merged);
  work.merged += 1;
}

/** Undefined if they are not the same dive, otherwise whether that changed anything. */
function tryToMergeInto(work: Import, dive: Dive, old: Dive): boolean | undefined {
  // A dive can be replaced only once.
  if (work.divesToRemove.includes(old)) return undefined;
  const merged = tryToMerge(work.divesToAdd, old, dive, work.preferImported);
  if (!merged) return undefined;
  if (samePersistentDive(old, merged)) return false;
  replaceDive(work, old, merged);
  return true;
}

/**
 * Brings `dives` of the import together with `old` ones, of a trip or of the whole log. Both
 * are sorted. Each is tried with the one before and the one after it, and goes into `trip` if
 * it is neither.
 */
function* mergeDiveTables(
  work: Import,
  dives: readonly Dive[],
  old: readonly Dive[],
  trip: DiveTrip | null,
): Steps<void> {
  let j = 0;
  let lastMergedInto = -1;
  for (const dive of dives) {
    if (pullDive(work.from.dives, dive) < 0) {
      reportInfo('merging unknown dives!');
      continue;
    }
    yield;
    while (j < old.length && diveLessThan(old[j], dive)) j += 1;

    if (j > 0 && (lastMergedInto < 0 || j > lastMergedInto + 1)) {
      if (endtime(old[j - 1]) > dive.when) {
        const changed = tryToMergeInto(work, dive, old[j - 1]);
        if (changed) lastMergedInto = j - 1;
        if (changed !== undefined) continue;
      }
    }
    if (j < old.length && j > lastMergedInto && endtime(dive) > old[j].when) {
      const changed = tryToMergeInto(work, dive, old[j]);
      if (changed) lastMergedInto = j;
      if (changed !== undefined) continue;
    }

    dive.divetrip = trip;
    addNewDive(work, dive);
  }
}

/**
 * Merges two versions of a dive, also of one added by hand. Of that there are no data of a
 * computer to go by, so time, duration and depth have to be equal. Null if they are not.
 */
function mergeSameDive(
  dives: Dive[],
  old: Dive,
  imported: Dive,
  preferImported: boolean,
): Dive | null {
  if (!isDcManuallyAddedDive(old.dcs[0]) || !isDcManuallyAddedDive(imported.dcs[0])) {
    return tryToMerge(dives, old, imported, preferImported);
  }
  if (
    old.when !== imported.when ||
    old.duration !== imported.duration ||
    old.maxdepth !== imported.maxdepth
  ) {
    return null;
  }
  const merged = mergeTwoDives(dives, old, imported, 0, preferImported);
  // Two versions of a made up profile are not two dive computers.
  const count = (preferImported ? imported : old).dcs.length;
  const before = merged.dcs.length;
  while (merged.dcs.length > count && isDcManuallyAddedDive(merged.dcs[merged.dcs.length - 1])) {
    merged.dcs.pop();
  }
  if (merged.dcs.length < before) fixupDive(dives, merged);
  return merged;
}

/** Takes the dive out of the import and its trip there, which it still knows. */
function pullImported(from: DiveLog, dive: Dive): void {
  pullDive(from.dives, dive);
  if (dive.divetrip) dive.divetrip.dives = dive.divetrip.dives.filter((other) => other !== dive);
}

/**
 * Merges what the log has already, whatever trip it is in: trips overlap if they are within
 * days of each other, so the first that does is not necessarily the one with these dives. A
 * merged dive stays in its old trip. The new dives of an imported trip go into the old trip
 * that has the others. What is left in the import are the new dives without such a trip.
 */
function* mergeKnownDives(work: Import): Steps<void> {
  const { log, from, preferImported } = work;
  const taken = new Set<Dive>();
  /** The old trip, by the imported one. */
  const knownTrips = new Map<DiveTrip, DiveTrip>();

  const ends = log.dives.map(endtime);
  /** When the last dive up to this one ended. C++ goes through all dives for each new one. */
  const lastEnds = ends.slice();
  for (let i = 1; i < ends.length; i += 1) lastEnds[i] = Math.max(lastEnds[i - 1], ends[i]);

  for (const imported of from.dives.slice()) {
    yield;
    const importedEnd = endtime(imported);
    let best: Dive | undefined;
    let bestMerged: Dive | null = null;
    let bestDistance = 0;
    let bestUnchanged = false;

    const first = Math.min(
      lowerBound(log.dives, (dive) => dive.when - imported.when),
      lowerBound(lastEnds, (end) => (end <= imported.when ? -1 : 0)),
    );
    for (let i = first; i < log.dives.length; i += 1) {
      const old = log.dives[i];
      if (old.when > imported.when && old.when >= importedEnd) break;
      // A dive merged with itself can lose computers that look alike, and an exact copy has
      // nothing to bring in, not even if the old dive is taken.
      if (old.when === imported.when && samePersistentDive(old, imported)) {
        best = old;
        bestMerged = null;
        break;
      }
      if (taken.has(old) || (old.when < imported.when && ends[i] <= imported.when)) continue;
      const merged = mergeSameDive(log.dives, old, imported, preferImported);
      if (!merged) continue;
      const unchanged = samePersistentDive(old, merged);
      const distance = Math.abs(old.when - imported.when);
      if (
        !best ||
        distance < bestDistance ||
        (distance === bestDistance && unchanged && !bestUnchanged)
      ) {
        best = old;
        bestMerged = merged;
        bestUnchanged = unchanged;
        bestDistance = distance;
      }
    }
    if (!best) continue;

    taken.add(best);
    if (imported.divetrip && best.divetrip && !knownTrips.has(imported.divetrip)) {
      knownTrips.set(imported.divetrip, best.divetrip);
    }
    if (bestMerged && !bestUnchanged) replaceDive(work, best, bestMerged);
    pullImported(from, imported);
  }

  for (const imported of from.dives.slice()) {
    const trip = imported.divetrip && knownTrips.get(imported.divetrip);
    if (!trip) continue;
    pullImported(from, imported);
    imported.divetrip = trip;
    addNewDive(work, imported);
  }
  from.trips = from.trips.filter((trip) => trip.dives.length > 0);
}

/** Has the dives of the import use the sites of the log where these are the same. */
function importSites({ log, from, sitesToAdd }: Import): void {
  const used = new Set(from.dives.map((dive) => dive.diveSite));
  const known = new Map<DiveSite, DiveSite>();
  for (const site of from.sites) {
    if (!used.has(site)) continue;
    const same = getSameSite(log.sites, site);
    if (same) {
      known.set(site, same);
    } else {
      site.dives = [];
      putSite(sitesToAdd, site);
    }
  }
  for (const dive of from.dives) {
    dive.diveSite = (dive.diveSite && known.get(dive.diveSite)) ?? dive.diveSite;
  }
  from.sites = [];
}

/**
 * Works out what an import changes, and changes nothing of `log`. `importLog` is used up by
 * it. `flags` are of ImportFlags.
 */
export function* processImportedDivesSteps(
  log: DiveLog,
  importLog: DiveLog,
  flags: number,
): Steps<ImportResult> {
  const work: Import = {
    divesToAdd: [],
    divesToRemove: [],
    tripsToAdd: [],
    sitesToAdd: [],
    devicesToAdd: [],
    log,
    from: importLog,
    preferImported: (flags & ImportFlags.PREFER_IMPORTED) !== 0,
    sequenceChanged: false,
    merged: 0,
  };
  if (importLog.dives.length === 0) return work;
  const mergeAllTrips = (flags & ImportFlags.MERGE_ALL_TRIPS) !== 0;
  const addToNewTrip = (flags & ImportFlags.ADD_TO_NEW_TRIP) !== 0;

  const newDiveHasNumber = importLog.dives.some((dive) => dive.number > 0);
  for (const device of importLog.devices) {
    if (!deviceExists(log.devices, device)) addToDeviceTable(work.devicesToAdd, device);
  }

  sortDiveTable(importLog.dives);
  yield* mergeImportedDives(importLog.dives);
  if (!addToNewTrip) autogroupDives(importLog);
  importSites(work);

  if (mergeAllTrips) yield* mergeKnownDives(work);

  for (const trip of importLog.trips) {
    const old =
      mergeAllTrips || trip.autogen
        ? log.trips.find((other) => tripsOverlap(trip, other))
        : undefined;
    if (old) {
      yield* mergeDiveTables(work, trip.dives, old.dives, old);
      trip.dives = [];
      continue;
    }
    for (const dive of trip.dives) {
      if (pullDive(importLog.dives, dive) >= 0) addNewDive(work, dive);
    }
    // The caller adds the dives.
    trip.dives = [];
    putTrip(work.tripsToAdd, trip);
  }
  importLog.trips = [];

  const left = importLog.dives.slice();
  if (addToNewTrip && left.length > 0) {
    const trip = createTripFromDive(left[0]);
    putTrip(work.tripsToAdd, trip);
    for (const dive of left) {
      if (!isAfterLast(log, dive)) work.sequenceChanged = true;
      dive.divetrip = trip;
      putDive(work.divesToAdd, dive);
    }
  } else {
    yield* mergeDiveTables(work, left, log.dives, null);
  }
  importLog.dives = [];

  // Dives that only come after the last one go on with its number. The merged ones are before
  // them, and have one.
  const last = log.dives.length ? log.dives[log.dives.length - 1].number : 0;
  const numbered = log.dives.length === 0 || last > 0;
  if (!work.sequenceChanged && numbered && !newDiveHasNumber) {
    work.divesToAdd.slice(work.merged).forEach((dive, i) => {
      dive.number = last + i + 1;
    });
  }
  return work;
}

export const processImportedDives = (
  log: DiveLog,
  importLog: DiveLog,
  flags: number,
): ImportResult => runSteps(processImportedDivesSteps(log, importLog, flags));

/** Brings the dives of `importLog`, which is used up by it, into `log`. */
export function* addImportedDivesSteps(
  log: DiveLog,
  importLog: DiveLog,
  flags: number,
): Steps<void> {
  const result = yield* processImportedDivesSteps(log, importLog, flags);

  // From here on without a break.
  selectSingleDive(null);
  for (const dive of result.divesToAdd) {
    const { divetrip, diveSite } = dive;
    dive.divetrip = null;
    dive.diveSite = null;
    if (divetrip) addDiveToTrip(divetrip, dive);
    if (diveSite) addDiveToSite(diveSite, dive);
  }
  deleteMultipleDives(log, result.divesToRemove);
  for (const dive of result.divesToAdd) putDive(log.dives, dive);
  for (const trip of result.tripsToAdd) putTrip(log.trips, trip);
  for (const site of result.sitesToAdd) registerSite(log.sites, site);
  for (const device of result.devicesToAdd) addToDeviceTable(log.devices, device);

  if (log === state.log) selection.currentDive = log.dives[log.dives.length - 1] ?? null;
}

export const addImportedDives = (log: DiveLog, importLog: DiveLog, flags: number): void =>
  runSteps(addImportedDivesSteps(log, importLog, flags));
