// AI-generated (Claude)
// Port of core/trip.cpp: dive trips, and which dives make one.

import { endtime, getLocation } from './dive';
import { compDives } from './divelist';
import { reportInfo } from './errors';
import { type Dive, DiveTrip } from './model';
import { lowerBound } from './numeric';

/** s. Three days without diving make a new trip. */
const TRIP_THRESHOLD = 3600 * 24 * 3;

/** When the first dive is, 0 without any. */
export const date = (trip: DiveTrip): number => (trip.dives.length ? trip.dives[0].when : 0);

const tripEnddate = (trip: DiveTrip): number => endtime(trip.dives[trip.dives.length - 1]);

/** The caller takes the dive out of its old trip first. */
export function addDiveToTrip(trip: DiveTrip, dive: Dive): void {
  if (dive.divetrip === trip) return;
  if (dive.divetrip) reportInfo('Warning: adding dive to trip, which already has a trip set');
  const index = lowerBound(trip.dives, (other) => compDives(other, dive));
  trip.dives.splice(index, 0, dive);
  dive.divetrip = trip;
}

/** The trip the dive was of. It stays in the log, also if this was its last dive. */
export function unregisterDiveFromTrip(dive: Dive): DiveTrip | null {
  const trip = dive.divetrip;
  if (!trip) return null;
  const index = trip.dives.indexOf(dive);
  if (index >= 0) trip.dives.splice(index, 1);
  dive.divetrip = null;
  return trip;
}

export function createTripFromDive(dive: Dive): DiveTrip {
  const trip = new DiveTrip();
  trip.location = getLocation(dive);
  return trip;
}

/** Whether there are less than three days between two trips. */
export function tripsOverlap(a: DiveTrip, b: DiveTrip): boolean {
  if (!a.dives.length || !b.dives.length) return false;
  return date(a) < date(b)
    ? tripEnddate(a) + TRIP_THRESHOLD >= date(b)
    : tripEnddate(b) + TRIP_THRESHOLD >= date(a);
}

export type DivesToAutogroup = {
  /** The dives from index `from` up to but not including `to`. */
  from: number;
  to: number;
  trip: DiveTrip;
  /** The trip is new, and the caller adds it to the log. */
  created: boolean;
};

/** Which dives without a trip belong together. Changes nothing. */
export function getDivesToAutogroup(dives: Dive[]): DivesToAutogroup[] {
  const groups: DivesToAutogroup[] = [];
  let last: Dive | null = null;
  // C++ reads `lastdive->divetrip`, which is still null for a dive of the group before.
  // That only happens with a gap in between, and a gap makes a new trip anyway.
  for (let i = 0; i < dives.length; i += 1) {
    const dive = dives[i];
    if (dive.divetrip) {
      last = dive;
      continue;
    }
    // The user took it out of its trip.
    if (dive.notrip) {
      last = null;
      continue;
    }

    const known: DiveTrip | null =
      last && dive.when < last.when + TRIP_THRESHOLD ? last.divetrip : null;
    const trip = known ?? createTripFromDive(dive);
    if (!known) trip.autogen = true;

    last = dive;
    let to = i + 1;
    for (; to < dives.length; to += 1) {
      const next = dives[to];
      if (next.divetrip || next.notrip || next.when >= last.when + TRIP_THRESHOLD) break;
      if (trip.location === '') trip.location = getLocation(next);
      last = next;
    }
    groups.push({ from: i, to, trip, created: !known });
    i = to - 1;
  }
  return groups;
}

/** By the first dive. A trip without dives comes before the others. */
export function compTrips(a: DiveTrip, b: DiveTrip): number {
  if (a === b) return 0;
  if (!a.dives.length || !b.dives.length) {
    return a.dives.length - b.dives.length || a.id - b.id;
  }
  return compDives(a.dives[0], b.dives[0]);
}

/** Adds in its place, which it returns. */
export function putTrip(trips: DiveTrip[], trip: DiveTrip): number {
  const index = lowerBound(trips, (other) => compTrips(other, trip));
  trips.splice(index, 0, trip);
  return index;
}

/** Takes the trip out. Returns the index it had, -1 if it was not there. */
export function pullTrip(trips: DiveTrip[], trip: DiveTrip): number {
  const index = trips.indexOf(trip);
  if (index >= 0) trips.splice(index, 1);
  return index;
}

export const sortTrips = (trips: DiveTrip[]): void => {
  trips.sort(compTrips);
};

export function isSingleDay(trip: DiveTrip): boolean {
  if (trip.dives.length <= 1) return true;
  const day = (when: number): number => Math.floor(when / 86400);
  return day(trip.dives[0].when) === day(trip.dives[trip.dives.length - 1].when);
}

export const shownDives = (trip: DiveTrip): number =>
  trip.dives.filter((dive) => !dive.hiddenByFilter).length;

/** `dive_trip::sort_dives()` */
export const sortDives = (trip: DiveTrip): void => {
  trip.dives.sort(compDives);
};

/** `trip_table::get_by_uniq_id()` */
export const getByUniqId = (trips: DiveTrip[], id: number): DiveTrip | null =>
  trips.find((trip) => trip.id === id) ?? null;
