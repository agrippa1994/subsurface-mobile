// AI-generated (Claude)
// What a change would come to, before it is made: the gas consumption the dive form shows
// while it is filled in, and the dive a merge would leave behind.
//
// From the module rather than from arithmetic here. For the consumption that is because it depends on gas
// compressibility and the dive's mean depth (`calculate_sac` in core/divelist.cpp): a second
// implementation could disagree with the file.

import { previewDive, previewNewDive } from '../../modules/ssrf-core/src';
import type { Dive, Units } from '@/models';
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

/** SAC as it would be once these values are saved, 0 for none. Without a `dive`, of a new one. */
export function previewSac(
  dive: Dive | null,
  values: DiveFormValues,
  units: Units,
  rules: DiveBasicsRules,
): number {
  const problem = diveFormProblem(values, units, rules);
  if (problem === 'fields' || problem === 'cylinders') {
    return 0;
  }
  try {
    if (!dive) {
      return values.cylinders.length > 0 ? previewNewDive(newDiveInput(values, units)).sac : 0;
    }
    const patch = sacPatch(diveFormPatch(dive, values, units));
    return isEmptyPatch(patch) ? dive.sac : previewDive(dive.id, patch).sac;
  } catch {
    // A preview is a convenience; a failure here must not stop the editor.
    // Whatever is wrong will be reported when the save attempts it for real.
    return 0;
  }
}
