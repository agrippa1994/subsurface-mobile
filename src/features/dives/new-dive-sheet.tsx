// AI-generated (Claude)
// The sheet a dive enters the logbook through, added by hand or shared by another diver:
// Cancel and Save, over the form the editor uses. Nothing is in the log until Save, which
// goes on to the dive's own screen.

import { useRouter } from 'expo-router';
import { useEffect, useEffectEvent, useRef } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { useStore } from '@tanstack/react-form';

import { FormPage } from '@/components/form-page';
import { HeaderAction, HeaderCancel } from '@/components/header-action';
import { DiveFormSections, useDiveForm } from './dive-form';
import { useDiscardQuestion } from '@/hooks/use-discard-question';

import type { SacOf } from '@/lib/dive-preview';
import { operationFailed, operationSucceeded } from '@/lib/haptics';
import type { Dive, Units } from '@/models';
import type { DiveFormValues } from '@/models/dive-form';
import type { DiveBasicsRules } from '@/models/dive-basics';
import { t } from '@/i18n';

export function NewDiveSheet({
  initial,
  self,
  sacOf,
  rules,
  units,
  save,
  error,
}: {
  initial: DiveFormValues;
  /** The dive as it arrived, if there is one to start from. */
  self?: Dive;
  sacOf: SacOf;
  rules: DiveBasicsRules;
  units: Units;
  /** Adds the dive. */
  save: (values: DiveFormValues) => Promise<Dive>;
  /** Why the last `save` failed. */
  error: unknown;
}) {
  const router = useRouter();

  const scroll = useRef<ScrollViewInstance>(null);
  // Where the top of the form is. Not 0: the content starts under the header, by an
  // inset known once it has scrolled, and until then it is at the top anyway.
  const topInset = useRef<number | null>(null);
  const scrollToTop = () => {
    if (topInset.current !== null) {
      scroll.current?.scrollTo({ y: -topInset.current });
    }
  };

  const form = useDiveForm({
    initial,
    rules,
    units,
    onSave: async (values) => {
      try {
        const dive = await save(values);
        operationSucceeded();
        letGo();
        router.replace(`/dives/${dive.id}`);
      } catch {
        // Shown above the form, from `error`.
        operationFailed();
        scrollToTop();
      }
    },
  });

  const untouched = useStore(form.store, (state) => state.isDefaultValue);
  const attempts = useStore(form.store, (state) => state.submissionAttempts);
  const saving = useStore(form.store, (state) => state.isSubmitting);
  const letGo = useDiscardQuestion({
    changed: !untouched,
    saving,
    title: t('diveForm.discardTitle'),
    message: t('diveForm.discardMessage'),
  });

  // What is wrong is at the top of the form, and Save is pressed from anywhere in it.
  const scrollToTopNow = useEffectEvent(scrollToTop);
  useEffect(() => {
    if (attempts > 0) {
      scrollToTopNow();
    }
  }, [attempts]);

  return (
    <FormPage
      ref={scroll}
      onScroll={(event) => {
        topInset.current = event.nativeEvent.contentInset.top;
      }}
      scrollEventThrottle={100}>
      <HeaderCancel onPress={() => router.back()} />
      <HeaderAction
        label={t('common.save')}
        done
        disabled={saving}
        onPress={() => void form.handleSubmit()}
      />
      <DiveFormSections
        form={form}
        self={self}
        sacOf={sacOf}
        rules={rules}
        units={units}
        errors={[error]}
      />
    </FormPage>
  );
}
