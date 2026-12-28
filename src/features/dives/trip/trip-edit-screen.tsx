// AI-generated (Claude)
// The trip editor: location and notes, the two things a trip has of its own.
//
// The usual form: the draft is turned into the smallest patch on save.
import { useForm, useStore } from '@tanstack/react-form';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, Text } from 'react-native';

import { fieldError, FormField, FormSection } from '@/components/form';
import { FormPage } from '@/components/form-page';
import { HeaderAction } from '@/components/header-action';
import { StatusView } from '@/components/status-view';

import { useDiscardQuestion } from '@/hooks/use-discard-question';
import { useTheme } from '@/hooks/use-theme';
import type { Trip } from '@/models';
import { errorText } from '@/models/errors';
import { buildTripPatch, tripDraftFrom } from '@/models/trips';
import { useTrips } from '@/queries/logbook';
import { useUpdateTrip } from '@/queries/logbook-mutations';
import { t } from '@/i18n';

export function TripEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tripId = Number(id);
  const tripsQuery = useTrips();
  const trip = tripsQuery.data?.find((candidate) => candidate.id === tripId);

  if (tripsQuery.error) {
    return (
      <StatusView
        kind="error"
        title={t('tripScreen.openFailed')}
        description={errorText(tripsQuery.error)}
        systemImage="exclamationmark.triangle"
      />
    );
  }
  if (tripsQuery.isPending) {
    return <StatusView kind="loading" title={t('tripScreen.opening')} />;
  }
  if (!trip) {
    return (
      <StatusView
        kind="empty"
        title={t('tripScreen.gone')}
        description={t('tripScreen.goneShort')}
        systemImage="suitcase"
      />
    );
  }
  // Keyed for the reason the dive editor is: a draft must not outlive its trip.
  return <TripEditForm key={trip.id} trip={trip} />;
}

function TripEditForm({ trip }: { trip: Trip }) {
  const router = useRouter();
  const theme = useTheme();
  const updateTrip = useUpdateTrip();
  const form = useForm({
    defaultValues: tripDraftFrom(trip),
    onSubmit: async ({ value }) => {
      const patch = buildTripPatch(trip, value);
      if (Object.keys(patch).length > 0) {
        await updateTrip.mutateAsync({ id: trip.id, patch });
      }
      letGo();
      router.back();
    },
  });
  const untouched = useStore(form.store, (state) => state.isDefaultValue);
  const saving = useStore(form.store, (state) => state.isSubmitting);
  const letGo = useDiscardQuestion({ changed: !untouched, saving });

  return (
    <FormPage>
      <Stack.Screen options={{ title: t('nav.editTrip') }} />
      <HeaderAction
        label={t('common.save')}
        done
        disabled={saving}
        onPress={() => void form.handleSubmit()}
      />

      {updateTrip.error ? (
        <Text selectable style={[styles.error, { color: theme.danger }]}>
          {fieldError([errorText(updateTrip.error)])}
        </Text>
      ) : null}

      <FormSection footer={t('tripScreen.editFooter')}>
        <form.Field name="location">
          {(field) => (
            <FormField
              label={t('tripScreen.location')}
              placeholder={t('tripScreen.locationPlaceholder')}
              value={field.state.value}
              onChangeText={field.handleChange}
              onBlur={field.handleBlur}
              autoCapitalize="words"
              returnKeyType="done"
            />
          )}
        </form.Field>
      </FormSection>

      <FormSection>
        <form.Field name="notes">
          {(field) => (
            <FormField
              label={t('dive.notes')}
              placeholder={t('tripScreen.notesPlaceholder')}
              value={field.state.value}
              onChangeText={field.handleChange}
              onBlur={field.handleBlur}
              multiline
            />
          )}
        </form.Field>
      </FormSection>
    </FormPage>
  );
}

const styles = StyleSheet.create({
  error: {
    fontSize: 15,
  },
});
