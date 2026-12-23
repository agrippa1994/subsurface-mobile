// AI-generated (Claude)
// Adding a dive by hand, for a dive with no computer, or one whose computer is gone.
//
// The dive goes on a dive computer named "manually added dive", with a profile the core
// draws from the figures (dive-edit.cpp, add_dive), which is what lets depth and duration
// be corrected later.

import { useState } from 'react';

import { NewDiveSheet } from '@/features/dives/new-dive-sheet';
import { newDiveSac } from '@/lib/dive-preview';
import { localNowWhen, type DiveBasicsRules } from '@/models/dive-basics';
import { newDiveFormValues, newDiveInput } from '@/models/dive-form';
import { useAddDive } from '@/queries/logbook-mutations';
import { useDefaultCylinder, useUnits } from '@/queries/settings';

export function AddDiveScreen() {
  const units = useUnits();
  const template = useDefaultCylinder();
  const addDive = useAddDive();
  const [now] = useState(() => localNowWhen(Date.now(), new Date().getTimezoneOffset()));
  const rules: DiveBasicsRules = { profileEditable: true, allowFuture: false, now };

  return (
    <NewDiveSheet
      initial={newDiveFormValues(now, units, template)}
      rules={rules}
      sacOf={newDiveSac(units, rules)}
      units={units}
      save={(values) => addDive.mutateAsync(newDiveInput(values, units))}
      error={addDive.error}
    />
  );
}
