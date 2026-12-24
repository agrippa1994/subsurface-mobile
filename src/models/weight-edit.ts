// AI-generated (Claude)
// Presentation model of the weights editor.
//
// The counterpart of ./cylinder-edit for `weightsystem_t` (core/equipment.h):
// pure functions, no React and no native module. The core stores a weight in
// grams; what the diver types is kilograms or pounds, so the conversion happens
// here, exactly once, and the editor binds to plain strings.
//
// Fields are text rather than numbers, see unit-input.ts.

import type { Dive, WeightSystem, WeightSystemPatch } from './index';
import { buildRowPatches } from './row-patches';
import { parseUnitInput, unitInputText } from './unit-input';
import type { Units } from './units';
import { t } from '@/i18n';

/**
 * One row of the weights editor.
 *
 * `sourceIndex` is the weightsystem's position in the dive's current list, or
 * null for one the user has just added - which is what lets the bindings
 * (dive-edit.cpp, `apply_weightsystems`) read a row missing from the list as
 * "delete this weight".
 */
export type WeightDraft = {
  /** Stable across edits, so React rows do not lose focus. Not sent. */
  key: string;
  sourceIndex: number | null;
  /** Free text: "integrated", "belt", "ankle". */
  description: string;
  /** Kilograms or pounds, per the unit system the draft was built with. */
  weightText: string;
};

let nextKey = 0;

function makeKey(): string {
  nextKey += 1;
  return `weight-${nextKey}`;
}

// --- Draft <-> core units --------------------------------------------------

export function weightDraftFrom(
  weight: WeightSystem,
  sourceIndex: number,
  units: Units
): WeightDraft {
  return {
    key: makeKey(),
    sourceIndex,
    description: weight.description,
    weightText: unitInputText('weight', weight.weightGrams, units),
  };
}

export function weightDraftsFrom(dive: Pick<Dive, 'weightsystems'>, units: Units): WeightDraft[] {
  return dive.weightsystems.map((weight, index) => weightDraftFrom(weight, index, units));
}

/** A new, blank weight row. */
export function newWeightDraft(): WeightDraft {
  return {
    key: makeKey(),
    sourceIndex: null,
    description: '',
    weightText: '',
  };
}

/**
 * The total the editor shows while typing. Plain arithmetic rather than a
 * `previewDive` round trip, because `dive::total_weight()` is exactly this sum -
 * unlike the SAC rate, there is no core physics to disagree with.
 */
export function totalWeightGrams(drafts: readonly WeightDraft[], units: Units): number {
  let total = 0;
  for (const draft of drafts) {
    total += parseUnitInput('weight', draft.weightText, units) ?? 0;
  }
  return total;
}

// --- Validation ------------------------------------------------------------

/** Per-row messages, keyed by the draft's `key`. Empty when everything parses. */
export type WeightErrors = Record<string, string>;

/**
 * What the editor refuses to save. Only a weight that is not a number: a blank
 * weight and a blank description are both legitimate - plenty of dives are
 * logged with "6 kg" and no idea what kind of belt it was, or the other way
 * around.
 */
export function validateWeightDrafts(
  drafts: readonly WeightDraft[],
  units: Units
): WeightErrors {
  const errors: WeightErrors = {};
  for (const draft of drafts) {
    if (parseUnitInput('weight', draft.weightText, units) === null) {
      errors[draft.key] = t('equipment.weight.invalid');
    }
  }
  return errors;
}

// --- Patch building --------------------------------------------------------

/**
 * The `weightsystems` key of a dive patch, or null when nothing about them changed. An
 * untouched weight keeps its `auto_filled` flag. See `buildRowPatches`.
 */
export function buildWeightPatches(
  dive: Pick<Dive, 'weightsystems'>,
  drafts: readonly WeightDraft[],
  units: Units,
): WeightSystemPatch[] | null {
  return buildRowPatches<WeightSystem, WeightDraft, WeightSystemPatch>(
    dive.weightsystems,
    drafts,
    (weight, index) => weightDraftFrom(weight, index, units),
    [
      {
        shown: (d) => d.description.trim(),
        patch: (d) => ({ description: d.description.trim() }),
      },
      {
        shown: (d) => d.weightText,
        patch: (d) => ({ weightGrams: parseUnitInput('weight', d.weightText, units) ?? 0 }),
      },
    ],
  );
}
