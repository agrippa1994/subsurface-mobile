// AI-generated (Claude)
// A dive another diver shared, in the editor before it enters the logbook. It comes with
// the next number here and without the sender's equipment (share.cpp), and is the
// diver's own from the start: whatever differed for them is corrected here.

import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';

import { NewDiveSheet } from '@/features/dives/new-dive-sheet';
import {
  closeSharedDive,
  openedSharedDive,
  type OpenedSharedDive,
} from '@/features/transfer/opened-shared-dive';
import { previewSharedDive } from '@/lib/dive-preview';
import { localNowWhen, rulesForDive } from '@/models/dive-basics';
import { diveFormPatch, diveFormValues } from '@/models/dive-form';
import { useAddSharedDive } from '@/queries/logbook-mutations';
import { useUnits } from '@/queries/settings';

export function SharedDiveScreen() {
  const [opened] = useState(openedSharedDive);
  // A link to this screen, or the app started again on it: the file is not there.
  return opened ? <SharedDiveForm opened={opened} /> : <Redirect href="/dives" />;
}

function SharedDiveForm({ opened }: { opened: OpenedSharedDive }) {
  const { path, dive } = opened;
  const units = useUnits();
  const addDive = useAddSharedDive();
  const [rules] = useState(() =>
    rulesForDive(dive, units, localNowWhen(Date.now(), new Date().getTimezoneOffset())),
  );
  const [initial] = useState(() => diveFormValues(dive, units));

  // However it is left. Saving has closed it by then.
  useEffect(() => () => closeSharedDive(opened, 'cancelled'), [opened]);

  return (
    <NewDiveSheet
      initial={initial}
      self={dive}
      preview={(patch) => previewSharedDive(path, patch)}
      rules={rules}
      units={units}
      save={async (values) => {
        const added = await addDive.mutateAsync({ path, patch: diveFormPatch(dive, values, units) });
        closeSharedDive(opened, 'success');
        return added;
      }}
      error={addDive.error}
    />
  );
}
