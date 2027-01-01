// AI-generated (Claude)
// Port of bindings/trips.cpp: grouping dives into trips, as the commands of desktop Subsurface
// do it (commands/command_divelist.cpp, command_edit_trip.cpp). Autogrouping is off in this
// app (see parseXml in logbook-io.ts): a trip is one a file or the user made.

import type { RemoveFromTripResult, Trip, UngroupResult } from '../../SsrfCore.types';
import { fail } from '../errors';
import { state, type Dive, type DiveTrip } from '../model';
import {
  addDiveToTrip,
  createTripFromDive,
  pullTrip,
  putTrip,
  sortTrips,
  unregisterDiveFromTrip,
} from '../trip';
import { getString, has, requireDives, requireInt, type Args } from './args';
import type { EditStep } from './edit-step';
import { tripToJson } from './marshal';

function requireTrip(args: Args, key: string): DiveTrip {
  const id = requireInt(args, key);
  return state.log.trips.find((trip) => trip.id === id) ?? fail(`no trip with id ${id}`);
}

/** Out of the old trip, which goes away with its last dive, and into the new one. */
function moveDiveToTrip(step: EditStep, dive: Dive, to: DiveTrip | null): void {
  if (dive.divetrip === to) return;
  step.changes(dive);
  const from = unregisterDiveFromTrip(dive);
  if (to) addDiveToTrip(to, dive);
  if (from?.dives.length === 0) pullTrip(state.log.trips, from);
}

/**
 * Without the trips that have no dives: nothing in the app can reach one, and the file does
 * not keep them. They come from a file with an empty <trip>.
 */
export const listTrips = (): Trip[] =>
  state.log.trips.filter((trip) => trip.dives.length > 0).map(tripToJson);

/** Named after the site of the first dive, unless the caller knows better. */
export function createTrip(args: Args, step: EditStep): Trip {
  step.changesNoDive();
  const dives = requireDives(args);
  step.facts.diveCount = dives.length;
  step.facts.tripLocation = getString(args, 'location');
  const trip = createTripFromDive(dives[0]);
  if (has(args, 'location')) trip.location = getString(args, 'location');
  putTrip(state.log.trips, trip);
  for (const dive of dives) moveDiveToTrip(step, dive, trip);
  // Its place follows from its first dive, which it has only now.
  sortTrips(state.log.trips);
  return tripToJson(trip);
}

/** A dive that is in another trip moves. */
export function addDivesToTrip(args: Args, step: EditStep): Trip {
  step.changesNoDive();
  const trip = requireTrip(args, 'tripId');
  const dives = requireDives(args);
  step.facts.diveCount = dives.length;
  step.facts.tripLocation = trip.location;
  for (const dive of dives) moveDiveToTrip(step, dive, trip);
  sortTrips(state.log.trips);
  return tripToJson(trip);
}

/**
 * Sets `notrip`: the user took these dives out, so desktop Subsurface must not group them
 * again if autogrouping is on there.
 */
export function removeDivesFromTrip(args: Args, step: EditStep): RemoveFromTripResult {
  step.changesNoDive();
  const dives = requireDives(args);
  step.facts.diveCount = dives.length;
  for (const dive of dives) {
    if (!dive.divetrip) continue;
    step.changes(dive);
    dive.notrip = true;
    moveDiveToTrip(step, dive, null);
  }
  sortTrips(state.log.trips);
  return { trips: state.log.trips.length };
}

/** What the caller leaves out stays. */
export function updateTrip(args: Args, step: EditStep): Trip {
  step.changesNoDive();
  const trip = requireTrip(args, 'id');
  if (has(args, 'location')) trip.location = getString(args, 'location');
  if (has(args, 'notes')) trip.notes = getString(args, 'notes');
  step.facts.tripLocation = trip.location;
  return tripToJson(trip);
}

/**
 * For logbooks of a build that still autogrouped. Those trips are in the file, and nothing
 * tells them from one the user made, so the user asks for this, and it takes them all.
 * `notrip` stays as it is: it would be in the file, where desktop Subsurface honours it.
 */
export function ungroupDives(_args: Args, step: EditStep): UngroupResult {
  step.changesNoDive();
  for (const dive of state.log.dives) dive.divetrip = null;
  state.log.trips = [];
  return { dives: state.log.dives.length, trips: 0 };
}
