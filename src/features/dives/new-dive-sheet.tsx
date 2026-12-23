// AI-generated (Claude)
// The sheet a dive enters the logbook through, added by hand or shared by another diver:
// Cancel and Save, over the form the editor uses. Nothing is in the log until Save, which
// goes on to the dive's own screen.

import { type NavigationAction, useNavigation, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance } from 'react-native';
import { useStore } from '@tanstack/react-form';

import { HeaderAction, HeaderCancel } from '@/components/header-action';
import { DiveFormSections, diveFormStyles, useDiveForm } from './dive-form';
import { useTheme } from '@/hooks/use-theme';
import { confirm } from '@/lib/alerts';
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
  const navigation = useNavigation();
  const theme = useTheme();
  const scroll = useRef<ScrollViewInstance>(null);
  // Where the top of the form is. Not 0: the content starts under the header, by an
  // inset known once it has scrolled, and until then it is at the top anyway.
  const topInset = useRef<number | null>(null);
  const scrollToTop = () => {
    if (topInset.current !== null) {
      scroll.current?.scrollTo({ y: -topInset.current });
    }
  };

  // The dive it opened on, once saved: leaving is then no longer a discard.
  const [savedId, setSavedId] = useState<number | null>(null);

  const form = useDiveForm({
    initial,
    rules,
    units,
    onSave: async (values) => {
      try {
        const dive = await save(values);
        operationSucceeded();
        setSavedId(dive.id);
      } catch {
        // Shown above the form, from `error`.
        operationFailed();
        scrollToTop();
      }
    },
  });

  const untouched = useStore(form.store, (state) => state.isDefaultValue);
  const attempts = useStore(form.store, (state) => state.submissionAttempts);
  const isSubmitting = useStore(form.store, (state) => state.isSubmitting);

  // What is wrong is at the top of the form, and Save is pressed from anywhere in it.
  const scrollToTopNow = useEffectEvent(scrollToTop);
  useEffect(() => {
    if (attempts > 0) {
      scrollToTopNow();
    }
  }, [attempts]);

  const [discardAction, setDiscardAction] = useState<NavigationAction | null>(null);
  usePreventRemove(!untouched && savedId === null && !discardAction, ({ data }) => {
    confirm({
      title: t('diveForm.discardTitle'),
      message: t('diveForm.discardMessage'),
      action: t('common.discard'),
      keep: t('diveForm.keepEditing'),
      destructive: true,
      onConfirm: () => setDiscardAction(data.action),
    });
  });

  // In an effect, since the guard above has to have let go first.
  useEffect(() => {
    if (discardAction) {
      navigation.dispatch(discardAction);
    } else if (savedId !== null) {
      router.replace(`/dives/${savedId}`);
    }
  }, [discardAction, navigation, router, savedId]);

  return (
    <ScrollView
      ref={scroll}
      onScroll={(event) => {
        topInset.current = event.nativeEvent.contentInset.top;
      }}
      scrollEventThrottle={100}
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={diveFormStyles.content}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag">
      <HeaderCancel onPress={() => router.back()} />
      <HeaderAction
        label={t('common.save')}
        done
        disabled={isSubmitting}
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
    </ScrollView>
  );
}
