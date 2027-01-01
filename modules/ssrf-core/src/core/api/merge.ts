// AI-generated (Claude)
// Port of bindings/merge.cpp: merging neighbouring dives, and reordering the computers of one.
// mergeDiveList() only builds the merged dive. What goes around it is the desktop's commands
// MergeDives and MoveDiveComputerToFront (commands/command_divelist.cpp). The rule of what may
// be merged is that of QMLManager::canMerge() in the legacy mobile app.

import type { Dive as DiveJson, MergePair, MergePreview, MergeResult } from '../../SsrfCore.types';
import { cloneMakeFirstDc, endtime, getDc, numberOfComputers } from '../dive';
import { fixupDive, mergeDiveList, registerDive } from '../divelist';
import { deleteSingleDive } from '../divelog';
import { addDiveToSite } from '../divesite';
import { fail } from '../errors';
import { isGaschange } from '../event';
import { state, type Dive } from '../model';
import { NO_SENSOR } from '../samples';
import { addDiveToTrip, sortTrips } from '../trip';
import type { Location } from '../units';
import { requireDive, requireDives, requireInt, type Args } from './args';
import type { EditStep } from './edit-step';
import { diveToJson } from './marshal';
import { mergePictures } from './pictures';

/** s: dives further apart are not one dive. */
const MERGE_MAX_GAP = 30 * 60;

const mayMerge = (earlier: Dive, later: Dive): boolean =>
  endtime(earlier) + MERGE_MAX_GAP >= later.when;

/** s on the surface between two dives of the table, 0 when they overlap. */
const surfaceGap = (earlier: Dive, later: Dive): number =>
  Math.max(0, later.when - endtime(earlier));

/**
 * Merging renumbers the cylinders. A gas change or a sensor that names a cylinder the dive
 * does not have, which a file can hold, would point at an arbitrary one afterwards.
 */
function cylinderReferencesValid({ cylinders: { length }, dcs }: Dive): boolean {
  return dcs.every(
    ({ events, tankSensorMappings }) =>
      events.every((ev) => !isGaschange(ev) || ev.gasIndex < length) &&
      tankSensorMappings.every(
        ({ sensorId, cylinderIndex }) =>
          sensorId === NO_SENSOR || (cylinderIndex >= 0 && cylinderIndex < length),
      ),
  );
}

/** The pairs of neighbours in the dive table that may be merged, oldest first. */
export function listMergePairs(): MergePair[] {
  const { dives } = state.log;
  const pairs: MergePair[] = [];
  for (let i = 1; i < dives.length; i += 1) {
    const [earlier, later] = [dives[i - 1], dives[i]];
    if (
      mayMerge(earlier, later) &&
      cylinderReferencesValid(earlier) &&
      cylinderReferencesValid(later)
    ) {
      pairs.push({
        earlierId: earlier.id,
        laterId: later.id,
        surfaceIntervalSec: surfaceGap(earlier, later),
      });
    }
  }
  return pairs;
}

/** The dives named, oldest first. Refused unless they are neighbours within reach. */
function requireMergeable(args: Args): Dive[] {
  const dives = requireDives(args);
  if (dives.length < 2) fail('merging takes at least two dives');
  if (!dives.every(cylinderReferencesValid)) {
    fail('a dive that names a cylinder it does not have cannot be merged');
  }
  const first = state.log.dives.indexOf(dives[0]);
  for (let i = 1; i < dives.length; i += 1) {
    if (state.log.dives[first + i] !== dives[i]) fail('only neighbouring dives can be merged');
    if (!mayMerge(dives[i - 1], dives[i])) {
      fail('dives more than 30 minutes apart cannot be merged');
    }
  }
  return dives;
}

type PreparedMerge = {
  dive: Dive;
  setLocation: Location | undefined;
  renumber: { dive: Dive; number: number }[];
};

/** Changes nothing in the log. */
function prepareMerge(dives: readonly Dive[]): PreparedMerge {
  const all = state.log.dives;
  const { dive: merged, setLocation } = mergeDiveList(all, dives);
  if (!merged) fail('merging takes at least two dives');
  mergePictures(merged, dives);

  const numbered = dives.find(({ number }) => number);
  if (numbered) merged.number = numbered.number;

  // The fixup only fills in a sample pressure that is not set, and these are the first dive's.
  for (const cyl of merged.cylinders) {
    cyl.sampleStart = 0;
    cyl.sampleEnd = 0;
  }
  fixupDive(all, merged);

  // The dives after it close the gap, if both ends are numbered in order. So 1 3 6 7 8 with 1
  // and 3 merged is 1 4 5 6: missing numbers stay missing. A number out of order ends it.
  const renumber: PreparedMerge['renumber'] = [];
  const first = dives[0].number;
  const last = dives[dives.length - 1].number;
  if (first && last && first < last) {
    let previous = first;
    for (const dive of all.slice(all.indexOf(dives[0]) + dives.length)) {
      const number = dive.number - (last - first);
      if (number <= previous) break;
      renumber.push({ dive, number });
      previous = number;
    }
  }
  return { dive: merged, setLocation, renumber };
}

/** What mergeDives would leave behind, for the question asked before it. */
export function previewMerge(args: Args): MergePreview {
  const dives = requireMergeable(args);
  const { dive, renumber } = prepareMerge(dives);
  let surfaceIntervalSec = 0;
  for (let i = 1; i < dives.length; i += 1)
    surfaceIntervalSec += surfaceGap(dives[i - 1], dives[i]);
  return { dive: diveToJson(dive), surfaceIntervalSec, renumberedDives: renumber.length };
}

/**
 * Enters `added` in the trip and the site it names, which do not know of it yet, and in the
 * table.
 */
function enterDive(added: Dive): void {
  const { divetrip, diveSite } = added;
  added.divetrip = null;
  added.diveSite = null;
  if (divetrip) addDiveToTrip(divetrip, added);
  if (diveSite) addDiveToSite(diveSite, added);
  registerDive(state.log.dives, added);
}

const removeDive = (dive: Dive): void => deleteSingleDive(state.log, state.log.dives.indexOf(dive));

/**
 * The merged dive comes before the others go, so that a trip they all were in is never empty.
 * Their other trips go away with their last dive. A site without dives stays.
 */
export function mergeDives(args: Args, step: EditStep): MergeResult {
  step.changesNoDive();
  const dives = requireMergeable(args);
  step.facts.diveNumbers = dives
    .map(({ number }) => number)
    .filter((number) => number > 0)
    .sort((a, b) => a - b);
  const { dive: merged, setLocation, renumber } = prepareMerge(dives);

  for (const { dive, number } of renumber) {
    step.changes(dive);
    dive.number = number;
  }
  enterDive(merged);
  dives.forEach(removeDive);
  sortTrips(state.log.trips);
  if (setLocation && merged.diveSite) merged.diveSite.location = setLocation;

  return { id: merged.id, dives: state.log.dives.length, trips: state.log.trips.length };
}

/**
 * Replaces the dive with a copy that has the computer in front. The core gives the copy a new
 * id, since there are two for a moment. Afterwards it has that of the dive, and so is the same
 * dive to the screens, as it is to the file.
 */
export function makeFirstDiveComputer(args: Args, step: EditStep): DiveJson {
  const dive = requireDive(args);
  step.changes(dive);
  step.isAbout(dive);
  const index = requireInt(args, 'dcIndex');
  const count = numberOfComputers(dive);
  if (index < 0 || index >= count) {
    fail(`dive computer ${index} out of range, the dive has ${count}`);
  }
  if (index === 0) return diveToJson(dive);

  step.facts.computerModel = getDc(dive, index).model;
  const copy = cloneMakeFirstDc(dive, index);
  copy.selected = false;
  enterDive(copy);
  removeDive(dive);
  copy.id = dive.id;
  sortTrips(state.log.trips);
  return diveToJson(copy);
}
