// AI-generated (Claude)
// Port of bindings/dive-edit.cpp: adding a dive by hand, and changing or previewing a change
// to one.

import type { Dive as DiveJson } from '../../SsrfCore.types';
import { cloneDive, cylinderRenumber, isCylinderUsed } from '../dive';
import { fakeDc, isDcManuallyAddedDive, makeManuallyAddedDiveDc } from '../divecomputer';
import {
  fixupDive,
  getDiveNrAtIdx,
  getInsertionIndex,
  registerDive,
  sortDiveTable,
  updateCylinderRelatedInfo,
} from '../divelist';
import { addDiveToSite, unregisterDiveFromDiveSite } from '../divesite';
import { getCylinderMapForRemove, removeCylinder } from '../equipment';
import { fail } from '../errors';
import type { GasMix } from '../gas';
import {
  Cylinder,
  CylinderUse,
  Dive,
  NUM_GAS_USE,
  state,
  WeightSystem,
  type DiveComputer,
} from '../model';
import { taglistAddTag, taglistCleanup } from '../tag';
import { sortDives, sortTrips } from '../trip';
import {
  asString,
  getBool,
  getInt,
  getSite,
  getString,
  getWhen,
  has,
  INT_MAX,
  isObject,
  requireArray,
  requireDive,
  requireInt,
  type Args,
} from './args';
import type { EditStep } from './edit-step';
import { diveSummaryToJson, diveToJson } from './marshal';
import { patchedPictures } from './pictures';

// The cap is for the profile's sake. The floor is above the core's SURFACE_THRESHOLD, under
// which a sample does not count as being under water.
const MIN_MANUAL_DEPTH_MM = 1000;
const MAX_MANUAL_DEPTH_MM = 500000;
const MAX_MANUAL_DURATION_SEC = 24 * 3600;
const MIN_DIVE_WHEN = 1;
/** 2030-01-01 UTC, past which the core's date parser gives 0. */
const MAX_DIVE_WHEN = 1893456000;
/** -100 C and 100 C */
const MIN_TEMPERATURE_MKELVIN = 173150;
const MAX_TEMPERATURE_MKELVIN = 373150;

type KeysOf<T, V> = { [K in keyof T]: T[K] extends V ? K : never }[keyof T];

// A partial update: overwrites the field if the patch mentions it. Null empties it.

function overwriteText<T>(patch: Args, key: string, target: T, field: KeysOf<T, string>): void {
  if (has(patch, key)) target[field] = getString(patch, key) as T[typeof field];
}

function overwriteInt<T>(patch: Args, key: string, target: T, field: KeysOf<T, number>): void {
  if (has(patch, key)) target[field] = getInt(patch, key, 0) as T[typeof field];
}

function patchCylinder(cyl: Cylinder, entry: Args): void {
  overwriteText(entry, 'description', cyl, 'description');
  overwriteInt(entry, 'sizeMl', cyl, 'size');
  overwriteInt(entry, 'workingPressureMbar', cyl, 'workingpressure');
  // As it is: 0/0 is how the core spells air, and resolving it here would make the air in the
  // saved file a nitrox of 20.9%.
  const mix: { -readonly [K in keyof GasMix]: number } = { ...cyl.gasmix };
  overwriteInt(entry, 'o2Permille', mix, 'o2');
  overwriteInt(entry, 'hePermille', mix, 'he');
  cyl.gasmix = mix;
  overwriteInt(entry, 'startMbar', cyl, 'start');
  overwriteInt(entry, 'endMbar', cyl, 'end');
  if (has(entry, 'use')) {
    const use = getInt(entry, 'use', CylinderUse.OC_GAS);
    if (use < 0 || use >= NUM_GAS_USE) fail("cylinder 'use' out of range");
    cyl.cylinderUse = use;
  }
}

/** Whether the entry describes a cylinder or weight that the dive already has. */
const isExisting = (entry: Args): boolean =>
  has(entry, 'sourceIndex') && entry.sourceIndex !== null;

/**
 * Checks the list and returns which of the dive's `count` entries it keeps. The list is the
 * whole result, not a delta: an entry with a `sourceIndex` is the one the dive has there, one
 * without is new. They stay in order and the new ones come last, so a patch can remove and
 * append, and nothing else.
 */
function keptEntries(
  list: unknown,
  count: number,
  noun: string,
): { entries: Args[]; kept: boolean[] } {
  if (!Array.isArray(list)) fail(`'${noun}s' must be an array`);
  let previous = -1;
  let seenNew = false;
  const kept = new Array<boolean>(count).fill(false);
  for (const entry of list) {
    if (!isObject(entry)) fail(`each entry of '${noun}s' must be an object`);
    if (!isExisting(entry)) {
      seenNew = true;
      continue;
    }
    if (seenNew) fail(`new ${noun}s must come after the existing ones`);
    const index = getInt(entry, 'sourceIndex', -1);
    if (index < 0 || index >= count) fail(`${noun} sourceIndex ${index} out of range`);
    if (index <= previous) fail(`${noun}s may not be reordered`);
    previous = index;
    kept[index] = true;
  }
  return { entries: list as Args[], kept };
}

function applyCylinders(d: Dive, list: unknown): void {
  const { entries, kept } = keptEntries(list, d.cylinders.length, 'cylinder');

  // There is no replacement for a cylinder that the samples or the gas switches refer to.
  kept.forEach((keep, index) => {
    if (!keep && isCylinderUsed(d, index)) {
      fail(`cylinder ${index} is used by the dive and cannot be removed`);
    }
  });

  // Back to front, so that the indices still to be visited stay right. Renumbering takes the
  // sensors and the gas switches along.
  for (let index = kept.length - 1; index >= 0; index -= 1) {
    if (kept[index]) continue;
    const mapping = getCylinderMapForRemove(d.cylinders.length, index);
    removeCylinder(d, index);
    cylinderRenumber(d, mapping);
  }

  entries.forEach((entry, at) => {
    if (!isExisting(entry)) {
      d.cylinders.push(new Cylinder());
      d.cylinders[at].manuallyAdded = true;
    }
    patchCylinder(d.cylinders[at], entry);
  });
}

/** On the same terms. Nothing else in a dive refers to a weight, so there is less to check. */
function applyWeightsystems(d: Dive, list: unknown): void {
  const { entries, kept } = keptEntries(list, d.weightsystems.length, 'weightsystem');
  d.weightsystems = d.weightsystems.filter((_, index) => kept[index]);
  entries.forEach((entry, at) => {
    if (!isExisting(entry)) d.weightsystems.push(new WeightSystem());
    const ws = d.weightsystems[at];
    overwriteText(entry, 'description', ws, 'description');
    if (has(entry, 'weightGrams')) {
      ws.weight = getInt(entry, 'weightGrams', 0);
      // The diver typed it, so it no longer follows from the type.
      ws.autoFilled = false;
    }
  });
}

/**
 * When the dive took place, its temperatures and, for a manually added one, the figures its
 * profile is drawn from. What the core would ignore is refused: depth and duration of a
 * downloaded dive come from its samples.
 */
function applyDiveBasics(d: Dive, patch: Args): void {
  let changed = false;

  if (has(patch, 'when')) {
    const when = getWhen(patch, 'when');
    if (when < MIN_DIVE_WHEN || when >= MAX_DIVE_WHEN) {
      fail("'when' must be a date from 1970 to the end of 2029");
    }
    d.when = when;
    d.dcs[0].when = when;
    changed = true;
  }

  const temperature = (key: string, field: 'airtemp' | 'watertemp'): void => {
    if (!has(patch, key)) return;
    const mkelvin = getInt(patch, key, 0);
    if (mkelvin !== 0 && (mkelvin < MIN_TEMPERATURE_MKELVIN || mkelvin > MAX_TEMPERATURE_MKELVIN)) {
      fail(`'${key}' is out of range`);
    }
    d[field] = mkelvin;
    changed = true;
  };
  temperature('airTempMkelvin', 'airtemp');
  temperature('waterTempMkelvin', 'watertemp');

  if (has(patch, 'maxDepthMm') || has(patch, 'durationSec') || has(patch, 'meanDepthMm')) {
    redrawProfile(d, d.dcs[0], patch);
    changed = true;
  }

  if (changed) {
    // Worked out again from the samples and the water temperature. The old water temperature
    // would otherwise stay within the range until the next load.
    d.mintemp = 0;
    d.maxtemp = 0;
    fixupDive(state.log.dives, d);
  }
}

function redrawProfile(d: Dive, dc: DiveComputer, patch: Args): void {
  if (!isDcManuallyAddedDive(dc)) {
    fail(
      'depth and duration can only be changed on a manually added dive: on this one they come from its samples',
    );
  }
  const given = (key: string, now: number): number =>
    has(patch, key) ? getInt(patch, key, 0) : now;
  const depth = given('maxDepthMm', dc.maxdepth);
  const seconds = given('durationSec', dc.duration);
  if (depth < MIN_MANUAL_DEPTH_MM || depth > MAX_MANUAL_DEPTH_MM) {
    fail("'maxDepthMm' must be from 1 m to 500 m");
  }
  if (seconds < 1 || seconds > MAX_MANUAL_DURATION_SEC) {
    fail("'durationSec' must be from 1 second to 24 hours");
  }
  // The old average belongs to the old profile. An average given is what the new one aims for.
  const isNew = has(patch, 'maxDepthMm') || has(patch, 'durationSec');
  const mean = given('meanDepthMm', isNew ? 0 : dc.meandepth);
  if (mean < 0 || mean >= depth) fail("'meanDepthMm' must be less than the maximum depth");

  dc.duration = seconds;
  dc.maxdepth = depth;
  dc.meandepth = mean;
  dc.samples.clear();
  fakeDc(dc);

  // The fixup takes the maximum from the samples just made, and only ever raises one that it
  // finds. CNS is of the profile that was replaced.
  dc.maxdepth = 0;
  d.maxdepth = 0;
  d.meandepth = 0;
  d.cns = 0;
}

/**
 * Applies what the patch mentions and leaves the rest. Changes the dive and nothing else, so
 * that it can be done to a copy: `siteUuid` is left to the caller.
 */
export function applyDivePatch(d: Dive, patch: Args): void {
  if (has(patch, 'media')) d.pictures = patchedPictures(d, patch.media);
  overwriteText(patch, 'notes', d, 'notes');
  overwriteText(patch, 'buddy', d, 'buddy');
  overwriteText(patch, 'diveguide', d, 'diveguide');
  overwriteText(patch, 'suit', d, 'suit');
  const whole = (key: 'rating' | 'visibility' | 'number', max: number): void => {
    const given = getInt(patch, key, d[key]);
    // What is there already may be anything, and may be sent back.
    if (given !== d[key] && (given < 0 || given > max)) fail(`'${key}' must be from 0 to ${max}`);
    d[key] = given;
  };
  whole('rating', 5);
  whole('visibility', 5);
  whole('number', INT_MAX);
  d.invalid = getBool(patch, 'invalid', d.invalid);

  if (has(patch, 'tags')) {
    if (!Array.isArray(patch.tags)) fail("'tags' must be an array of strings");
    d.tags = [];
    for (const tag of patch.tags) taglistAddTag(d.tags, asString(tag));
    taglistCleanup(d.tags);
  }

  if (has(patch, 'cylinders')) {
    applyCylinders(d, patch.cylinders);
    // SAC, OTU and CNS follow from the cylinders and their pressures.
    updateCylinderRelatedInfo(state.log.dives, d);
  }
  if (has(patch, 'weightsystems')) applyWeightsystems(d, patch.weightsystems);

  // After the cylinders, since fixing the dive up works out its SAC.
  applyDiveBasics(d, patch);
}

export function requirePatch(args: Args): Args {
  const patch = has(args, 'patch') ? args.patch : undefined;
  return isObject(patch) ? patch : fail("missing required object argument 'patch'");
}

/** Returns whether the dive's date changed: the tables then need sorting. */
function editDive(step: EditStep, d: Dive, patch: Args): boolean {
  step.changes(d);
  const was = d.when;
  applyDivePatch(d, patch);

  if (has(patch, 'siteUuid')) {
    const site = getSite(patch, 'siteUuid');
    unregisterDiveFromDiveSite(d);
    if (site) addDiveToSite(site, d);
  }

  // A new date moves the dive within the tables and nothing more: it stays in its trip
  // wherever the date falls, and keeps its number.
  if (d.when === was) return false;
  if (d.divetrip) sortDives(d.divetrip);
  return true;
}

type RowEdit = { target: Dive; patch: Args };

/**
 * A number, and a photo, is one dive's alone in a log kept with care. Refuses a batch that
 * would give either to a second dive.
 */
function requireExclusive(edits: readonly RowEdit[]): void {
  const { dives } = state.log;
  const linked = new Set(dives.flatMap(({ pictures }) => pictures.map(({ filename }) => filename)));
  const numbers = new Set<number>();
  const renumbered = new Set<Dive>();
  for (const { target, patch } of edits) {
    if (has(patch, 'number')) {
      renumbered.add(target);
      const number = getInt(patch, 'number', 0);
      if (number && numbers.has(number)) fail(`number ${number} is given twice`);
      if (number) numbers.add(number);
    }
    if (has(patch, 'media')) {
      for (const { filename } of (patch.media as { add: { filename: string }[] }).add) {
        if (linked.has(filename)) fail('a photo is linked to a dive already');
        linked.add(filename);
      }
    }
  }
  for (const dive of dives) {
    if (!renumbered.has(dive) && numbers.has(dive.number)) {
      fail(`number ${dive.number} is another dive's`);
    }
  }
}

/** Whether two replies say the same, in whatever order their fields are. */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => key in b && sameJson((a as Args)[key], (b as Args)[key]))
  );
}

/**
 * All of the edits or none: each is tried on a copy of its dive first, and what a dive
 * refuses, it refuses there, before the log has changed.
 *
 * A row may say what its dive was when the edit was made up (`before`, a listDives row), and
 * is refused if that has changed since. `exclusive`: see requireExclusive().
 */
export function updateDives(args: Args, step: EditStep): DiveJson[] {
  const byId = new Map(state.log.dives.map((d) => [d.id, d]));
  const edits: RowEdit[] = [];
  const seen = new Set<Dive>();
  for (const row of requireArray(args, 'rows') as Args[]) {
    const id = requireInt(row, 'id');
    const target = byId.get(id) ?? fail(`no dive with id ${id}`);
    if (seen.has(target)) fail(`dive ${id} is in the batch twice`);
    seen.add(target);
    if (has(row, 'before') && !sameJson(row.before, diveSummaryToJson(target))) {
      fail(`dive ${id} has changed since`);
    }
    const patch = requirePatch(row);
    applyDivePatch(cloneDive(target), patch);
    // Refuses one there is not, too.
    getSite(patch, 'siteUuid');
    edits.push({ target, patch });
  }
  if (getBool(args, 'exclusive', false)) requireExclusive(edits);

  // Told as what it is to the diver: an edit of that dive, or of several.
  step.facts.kind = edits.length === 1 ? 'updateDive' : 'bulkEdit';
  step.facts.diveCount = edits.length;
  if (edits.length === 1) step.isAbout(edits[0].target);

  let moved = false;
  for (const { target, patch } of edits) moved = editDive(step, target, patch) || moved;
  if (moved) {
    sortDiveTable(state.log.dives);
    sortTrips(state.log.trips);
  }
  return edits.map(({ target }) => diveToJson(target));
}

/**
 * A dive as the diver describes it, not yet in the log. Without the core's default cylinder:
 * with no pressures it gives no SAC, and only says "unknown".
 */
function newManualDive(args: Args): Dive {
  requireInt(args, 'when');
  requireInt(args, 'durationSec');
  requireInt(args, 'maxDepthMm');
  const d = new Dive();
  makeManuallyAddedDiveDc(d.dcs[0]);
  applyDivePatch(d, args);
  return d;
}

export function addDive(args: Args, step: EditStep): DiveJson {
  step.changesNoDive();
  // Looked up first, so that a site no longer there adds nothing.
  const site = getSite(args, 'siteUuid');
  const { dives } = state.log;

  const d = newManualDive(args);
  // The core's rule: the next number at the end of the log, none in the middle. The dive
  // joins no trip, not even one whose dates it falls between.
  if (!has(args, 'number')) d.number = getDiveNrAtIdx(dives, getInsertionIndex(dives, d));
  registerDive(dives, d);
  if (site) addDiveToSite(site, d);
  return diveToJson(d);
}

/** What addDive would add, for the SAC on the form. The log is untouched. */
export const previewNewDive = (args: Args): DiveJson => diveToJson(newManualDive(args));

/**
 * What the dive would be with the patch, for the SAC rate that follows while the user types
 * sizes and pressures. `siteUuid` is ignored.
 */
export function previewDive(args: Args): DiveJson {
  const copy = cloneDive(requireDive(args));
  applyDivePatch(copy, requirePatch(args));
  updateCylinderRelatedInfo(state.log.dives, copy);
  return diveToJson(copy);
}
