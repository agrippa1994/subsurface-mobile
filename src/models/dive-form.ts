// AI-generated (Claude)
// The dive form as a whole: what it opens with, what is wrong with it, and the change it
// makes. Its parts are dive-edit.ts, dive-basics.ts, cylinder-edit.ts and weight-edit.ts.
//
// Saving and the gas consumption shown while typing both come from here, so the figure on
// screen is of exactly what Save would write.

import {
  buildCylinderPatches,
  cylinderDraftsFrom,
  newCylinderDraft,
  validateCylinderDrafts,
  type CylinderDraft,
} from './cylinder-edit';
import {
  buildDiveBasicsPatch,
  buildNewDiveBasics,
  diveBasicsDraftFrom,
  newDiveBasicsDraft,
  validateDiveBasics,
  type DiveBasicsDraft,
  type DiveBasicsRules,
} from './dive-basics';
import {
  BLANK_DIVE_DRAFT,
  buildDivePatch,
  diveDraftFrom,
  type DiveDraft,
  type RecordedDive,
} from './dive-edit';
import type { Cylinder, Dive, DivePatch, NewDiveInput } from './index';
import type { Units } from './units';
import {
  buildWeightPatches,
  validateWeightDrafts,
  weightDraftsFrom,
  type WeightDraft,
} from './weight-edit';

/**
 * The drafts, plus the raw tag text, so that a trailing comma survives being typed. The
 * cylinder and weight rows carry the identity a row needs to survive a re-render (`key`).
 */
export type DiveFormValues = DiveDraft &
  DiveBasicsDraft & {
    tagText: string;
    cylinders: CylinderDraft[];
    weights: WeightDraft[];
  };

export function diveFormValues(dive: Dive, units: Units): DiveFormValues {
  const draft = diveDraftFrom(dive);
  return {
    ...draft,
    ...diveBasicsDraftFrom(dive, units),
    tagText: draft.tags.join(', '),
    cylinders: cylinderDraftsFrom(dive, units),
    weights: weightDraftsFrom(dive, units),
  };
}

/** A dive nobody has filled in, but for the default cylinder, as the core's own new dive has it. */
export function newDiveFormValues(
  when: number,
  units: Units,
  cylinder: Cylinder | null,
): DiveFormValues {
  return {
    ...BLANK_DIVE_DRAFT,
    ...newDiveBasicsDraft(when),
    tagText: '',
    cylinders: cylinder ? [newCylinderDraft(cylinder, units)] : [],
    weights: [],
  };
}

/** Which part of the form holds something that cannot be saved. The first of them. */
export type DiveFormProblem = 'fields' | 'cylinders' | 'weights';

export function diveFormProblem(
  values: DiveFormValues,
  units: Units,
  rules: DiveBasicsRules,
): DiveFormProblem | null {
  const wrong = (errors: object) => Object.keys(errors).length > 0;
  if (wrong(validateDiveBasics(values, units, rules))) {
    return 'fields';
  }
  if (wrong(validateCylinderDrafts(values.cylinders, units))) {
    return 'cylinders';
  }
  return wrong(validateWeightDrafts(values.weights, units)) ? 'weights' : null;
}

/**
 * Everything but the basics, which a new dive has to have. Throws if the rows were
 * reordered, which the editor cannot do: that would be a bug.
 */
function restOfPatch(
  before: RecordedDive & Pick<Dive, 'cylinders' | 'weightsystems'>,
  values: DiveFormValues,
  units: Units,
): DivePatch {
  const cylinders = buildCylinderPatches(before, values.cylinders, units);
  const weightsystems = buildWeightPatches(before, values.weights, units);
  return {
    ...buildDivePatch(before, values),
    ...(cylinders && { cylinders }),
    ...(weightsystems && { weightsystems }),
  };
}

/** The smallest patch that turns `dive` into what the form says. */
export function diveFormPatch(dive: Dive, values: DiveFormValues, units: Units): DivePatch {
  return { ...restOfPatch(dive, values, units), ...buildDiveBasicsPatch(dive, values, units) };
}

/** The dive the form describes, once `diveFormProblem` has passed it. */
export function newDiveInput(values: DiveFormValues, units: Units): NewDiveInput {
  const blank = { ...BLANK_DIVE_DRAFT, cylinders: [], weightsystems: [] };
  return { ...restOfPatch(blank, values, units), ...buildNewDiveBasics(values, units) };
}

/** The part of a change the gas consumption follows from: the gas used, and the profile. */
export function sacPatch({
  cylinders,
  durationSec,
  maxDepthMm,
  meanDepthMm,
}: DivePatch): DivePatch {
  return {
    ...(cylinders && { cylinders }),
    ...(durationSec !== undefined && { durationSec }),
    ...(maxDepthMm !== undefined && { maxDepthMm }),
    ...(meanDepthMm !== undefined && { meanDepthMm }),
  };
}
