// AI-generated (Claude)
// What a change would come to, before it is made: the gas consumption the dive form shows
// while it is filled in, and the dive a merge would leave behind.
//
// From the module rather than from arithmetic here. For the consumption that is because it depends on gas
// compressibility and the dive's mean depth (`calculate_sac` in core/divelist.cpp): a second
// implementation could disagree with the file.

import { previewDive, previewNewDive, previewSharedDive } from '../../modules/ssrf-core/src';
import type { Dive, DivePatch, Units } from '@/models';
import type { DiveBasicsRules } from '@/models/dive-basics';
import { isEmptyPatch } from '@/models/dive-edit';
import {
  diveFormPatch,
  diveFormProblem,
  newDiveInput,
  sacPatch,
  type DiveFormValues,
} from '@/models/dive-form';

export { previewMerge } from '../../modules/ssrf-core/src';

/** SAC as it would be once the form's values are saved, 0 for none. */
export type SacOf = (values: DiveFormValues) => number;

function sacPreview(units: Units, rules: DiveBasicsRules, compute: SacOf): SacOf {
  return (values) => {
    const problem = diveFormProblem(values, units, rules);
    if (problem === 'fields' || problem === 'cylinders') {
      return 0;
    }
    try {
      return compute(values);
    } catch {
      // A preview is a convenience; a failure here must not stop the editor.
      // Whatever is wrong will be reported when the save attempts it for real.
      return 0;
    }
  };
}

function changedDiveSac(
  dive: Dive,
  units: Units,
  rules: DiveBasicsRules,
  preview: (patch: DivePatch) => Dive,
): SacOf {
  return sacPreview(units, rules, (values) => {
    const patch = sacPatch(diveFormPatch(dive, values, units));
    return isEmptyPatch(patch) ? dive.sac : preview(patch).sac;
  });
}

/** Of a dive added by hand. */
export function newDiveSac(units: Units, rules: DiveBasicsRules): SacOf {
  return sacPreview(units, rules, (values) =>
    values.cylinders.length > 0 ? previewNewDive(newDiveInput(values, units)).sac : 0,
  );
}

/** Of a dive in the log. */
export function loggedDiveSac(dive: Dive, units: Units, rules: DiveBasicsRules): SacOf {
  return changedDiveSac(dive, units, rules, (patch) => previewDive(dive.id, patch));
}

/** Of the dive in the file at `path`, which another diver shared. */
export function sharedDiveSac(
  path: string,
  dive: Dive,
  units: Units,
  rules: DiveBasicsRules,
): SacOf {
  return changedDiveSac(dive, units, rules, (patch) => previewSharedDive(path, patch));
}
