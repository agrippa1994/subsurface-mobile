// AI-generated (Claude)
// A dive another diver shared, in the editor before it enters the logbook. It comes with
// the next number here and without the sender's equipment (share.cpp), and is the
// diver's own from the start: whatever differed for them is corrected here.

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { HeaderCancel } from '@/components/header-action';
import { StatusView } from '@/components/status-view';
import { NewDiveSheet } from '@/features/dives/new-dive-sheet';
import { sharedDiveSac } from '@/lib/dive-preview';
import { sharedDivePath } from '@/lib/shared-dive-file';
import type { Dive } from '@/models';
import { localNowWhen, rulesForDive } from '@/models/dive-basics';
import { diveFormPatch, diveFormValues } from '@/models/dive-form';
import { errorText } from '@/models/errors';
import { useSharedDive } from '@/queries/logbook';
import { useAddSharedDive } from '@/queries/logbook-mutations';
import { useUnits } from '@/queries/settings';
import { t } from '@/i18n';

export function SharedDiveScreen() {
  const { file } = useLocalSearchParams<{ file: string }>();
  const router = useRouter();
  const { data, error } = useSharedDive(file);
  if (data) {
    return <SharedDiveForm path={sharedDivePath(file)} shared={data} />;
  }
  return (
    <>
      <HeaderCancel onPress={() => router.back()} />
      {error ? (
        <StatusView
          kind="error"
          title={t('dive.notFound')}
          description={errorText(error)}
          systemImage="questionmark.circle"
        />
      ) : (
        <StatusView kind="loading" title={t('dive.opening')} />
      )}
    </>
  );
}

function SharedDiveForm({ path, shared }: { path: string; shared: Dive }) {
  // As it opened. It is read again whenever the log changes, by adding a site here for one,
  // and the form is a change to what it was made from.
  const [dive] = useState(shared);
  const units = useUnits();
  const addDive = useAddSharedDive();
  const [rules] = useState(() =>
    rulesForDive(dive, units, localNowWhen(Date.now(), new Date().getTimezoneOffset())),
  );
  const [initial] = useState(() => diveFormValues(dive, units));

  return (
    <NewDiveSheet
      initial={initial}
      self={dive}
      sacOf={sharedDiveSac(path, dive, units, rules)}
      rules={rules}
      units={units}
      save={(values) => addDive.mutateAsync({ path, patch: diveFormPatch(dive, values, units) })}
      error={addDive.error}
    />
  );
}
