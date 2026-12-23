// AI-generated (Claude)
// The dive editor: the fields a diver fills in after the dive.
//
// Depth, duration and the samples come from the dive computer and are not
// editable here, unless the dive was added by hand, when they are all there is.
// The rest is what the diver knows: date, temperatures, site, buddies, tags,
// gear, conditions, notes.
//
// The form holds the draft and is turned into the smallest possible
// `updateDive` patch on save (models/dive-edit.ts, models/dive-basics.ts): the
// form hands over full values, so the diff against the loaded dive is what keeps
// a field nobody touched from being written back.

import { Stack, useLocalSearchParams, usePathname, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { HeaderAction } from '@/components/header-action';
import { FormButtonRow, FormSection } from '@/components/form';
import { StatusView } from '@/components/status-view';
import { DiveFormSections, diveFormStyles, useDiveForm } from '@/features/dives/dive-form';
import { useTheme } from '@/hooks/use-theme';
import { useLastRestore, useLeaveWhenGone } from '@/features/history/use-leave-when-gone';
import { operationSucceeded } from '@/lib/haptics';
import { rememberScreenOfLastChange } from '@/lib/logbook-history';
import { diveScreenOfEditor } from '@/models/logbook-history';
import type { Dive, Units } from '@/models';
import {
  diveBasicsDraftFrom,
  isManualDive,
  localNowWhen,
  type DiveBasicsRules,
} from '@/models/dive-basics';
import { isEmptyPatch } from '@/models/dive-edit';
import { diveFormPatch, diveFormValues } from '@/models/dive-form';
import { errorText } from '@/models/errors';
import { useDive } from '@/queries/logbook';
import { useDeleteDive, useUpdateDive } from '@/queries/logbook-mutations';
import { useUnits } from '@/queries/settings';
import { t } from '@/i18n';

export function DiveEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const diveId = Number(id);
  const units = useUnits();

  // The dive is read from the module rather than the cached list: the list rows
  // carry no notes or suit, and the editor writes those too.
  const diveQuery = useDive(diveId);
  const lastRestore = useLastRestore();
  useLeaveWhenGone(diveQuery.error !== null);

  if (diveQuery.error) {
    return (
      <StatusView
        kind="error"
        title={t('dive.notFound')}
        description={errorText(diveQuery.error)}
        systemImage="questionmark.circle"
      />
    );
  }

  if (!diveQuery.data) {
    return <StatusView kind="loading" title={t('dive.opening')} />;
  }

  // Keyed on the dive so the form is rebuilt from scratch if the log is
  // reloaded underneath the editor - ids are process-local, and a draft over a
  // dive that no longer exists would save into the wrong one. An undo counts: a draft
  // made from what it took back would put that back on Save.
  return <DiveEditForm key={`${diveQuery.data.id}-${lastRestore}`} dive={diveQuery.data} units={units} />;
}

function DiveEditForm({ dive, units }: { dive: Dive; units: Units }) {
  const router = useRouter();
  const pathname = usePathname();
  const theme = useTheme();
  const updateDive = useUpdateDive();
  const deleteDive = useDeleteDive();

  const [rules] = useState<DiveBasicsRules>(() => ({
    profileEditable: isManualDive(dive),
    allowFuture: dive.planned,
    now: localNowWhen(Date.now(), new Date().getTimezoneOffset()),
    seed: diveBasicsDraftFrom(dive, units),
  }));

  const initial = useMemo(() => diveFormValues(dive, units), [dive, units]);

  const form = useDiveForm({
    initial,
    rules,
    units,
    onSave: async (value) => {
      const patch = diveFormPatch(dive, value, units);
      if (!isEmptyPatch(patch)) {
        await updateDive.mutateAsync({ id: dive.id, patch });
      }
      router.back();
    },
  });

  const onDelete = useCallback(() => {
    void (async () => {
      await deleteDive.mutateAsync(dive.id);
      operationSucceeded();
      // Undoing this comes back to the dive's own screen, which this closes.
      rememberScreenOfLastChange(diveScreenOfEditor(pathname));
      // Not back(): the screen behind is this dive's detail view, which
      // would come up as "Dive not found". Pop past it to whatever opened
      // the dive - the dive list, or the site it was opened from.
      router.dismiss(2);
    })().catch(() => undefined); // Shown above the form, from deleteDive.error.
  }, [deleteDive, dive, pathname, router]);

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={diveFormStyles.content}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag">
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <>
            <Stack.Screen options={{ title: t('nav.editDive') }} />
            {/* A native bar button item, so Save gets the system confirmation
                style (prominent liquid glass on iOS 26). */}
            <HeaderAction
              label={t('common.save')}
              done
              disabled={isSubmitting}
              onPress={() => void form.handleSubmit()}
            />
          </>
        )}
      </form.Subscribe>

      <DiveFormSections
        form={form}
        self={dive}
        rules={rules}
        units={units}
        errors={[updateDive.error, deleteDive.error]}
      />

      <FormSection>
        <FormButtonRow label={t('diveForm.deleteDive')} onPress={onDelete} destructive />
      </FormSection>

      <View style={diveFormStyles.footerSpace} />
    </ScrollView>
  );
}
