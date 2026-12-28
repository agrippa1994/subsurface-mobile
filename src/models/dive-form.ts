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
  BLANK_BASICS,
  buildDiveBasicsPatch,
  diveBasicsDraftFrom,
  validateDiveBasics,
  type BasicsOfDive,
  type DiveBasicsDraft,
  type DiveBasicsRules,
} from './dive-basics';
import {
  BLANK_DIVE_DRAFT,
  buildDivePatch,
  diveDraftFrom,
  parseNameList,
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
 * The drafts. The tags are held as their text alone, so that a trailing comma survives
 * being typed: `parseNameList` tells which they are. The cylinder and weight rows carry the
 * identity a row needs to survive a re-render (`key`).
 */
export type DiveFormValues = Omit<DiveDraft, 'tags'> &
  DiveBasicsDraft & {
    tagText: string;
    cylinders: CylinderDraft[];
    weights: WeightDraft[];
  };

/** What the form reads of a dive. */
type DiveOfForm = RecordedDive & BasicsOfDive & Pick<Dive, 'cylinders' | 'weightsystems'>;

/** What a new dive is a change of. */
const BLANK_DIVE: DiveOfForm = {
  ...BLANK_DIVE_DRAFT,
  ...BLANK_BASICS,
  cylinders: [],
  weightsystems: [],
};

export function diveFormValues(dive: DiveOfForm, units: Units): DiveFormValues {
  const { tags, ...draft } = diveDraftFrom(dive);
  return {
    ...draft,
    ...diveBasicsDraftFrom(dive, units),
    tagText: tags.join(', '),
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
    ...diveFormValues(BLANK_DIVE, units),
    when,
    cylinders: cylinder ? [newCylinderDraft(cylinder, units)] : [],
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
 * The smallest patch that turns `dive` into what the form says. Throws if the rows were
 * reordered, which the editor cannot do: that would be a bug.
 */
export function diveFormPatch(dive: DiveOfForm, values: DiveFormValues, units: Units): DivePatch {
  const cylinders = buildCylinderPatches(dive, values.cylinders, units);
  const weightsystems = buildWeightPatches(dive, values.weights, units);
  return {
    ...buildDivePatch(dive, { ...values, tags: parseNameList(values.tagText) }),
    ...buildDiveBasicsPatch(dive, values, units),
    ...(cylinders && { cylinders }),
    ...(weightsystems && { weightsystems }),
  };
}

/** The dive the form describes, once `diveFormProblem` has passed it. */
export function newDiveInput(values: DiveFormValues, units: Units): NewDiveInput {
  const { durationSec = 0, maxDepthMm = 0, ...rest } = diveFormPatch(BLANK_DIVE, values, units);
  return { ...rest, when: values.when, durationSec, maxDepthMm };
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
