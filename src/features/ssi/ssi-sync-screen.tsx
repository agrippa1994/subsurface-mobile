// AI-generated (Claude)
// The step between "Sync to SSI" and the dive actually going up: choosing which
// SSI dive site it belongs to.
//
// SSI files every dive against a site from its own global catalogue, and the
// site in this app's logbook is not one of them - the two are unrelated
// databases. What connects them is the position: if the dive's site has
// coordinates and SSI knows a site within a few kilometres, that site is
// preselected and the whole screen is one confirmation. Otherwise the diver
// searches SSI's catalogue by name.
//
// The choice is not persisted. It belongs to this upload, and the mapping from
// one of our sites to one of SSI's is a guess the diver confirms each time.

import { useForm } from '@tanstack/react-form';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { fieldError, FormButtonRow, FormSection, FormValueRow } from '@/components/form';
import { StatusView } from '@/components/status-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { alertFailure, confirm } from '@/lib/alerts';
import { operationSucceeded } from '@/lib/haptics';
import { formatDepth, udegToDegrees } from '@/models';
import { toDiveRow } from '@/models/dive-list';
import { errorText } from '@/models/errors';
import { formatDuration } from '@/models/duration';
import type { SsiBuddy } from '@/models/ssi/buddies';
import type { SsiSite } from '@/models/ssi/sites';
import { useDive, useProfile, useSites } from '@/queries/logbook';
import { useSettings } from '@/queries/settings';
import {
  isSyncedToSsi,
  useSsiAccount,
  useSsiLogbook,
  useSsiNearestSite,
  useSsiSiteIndex,
  useSyncDiveToSsi,
} from '@/queries/ssi';
import { t } from '@/i18n';

import { SsiBuddyPicker } from './ssi-buddy-picker';
import { SsiSitePicker } from './ssi-site-picker';

export function SsiSyncScreen({ diveId }: { diveId: number }) {
  const theme = useTheme();
  const router = useRouter();
  const { units } = useSettings();

  const diveQuery = useDive(diveId);
  const profileQuery = useProfile(diveId);
  const { data: sites = [] } = useSites();
  const account = useSsiAccount();
  // Gated on the account: without one the screen only points at Settings, and
  // the catalogue costs a sizeable download the first time it is asked for.
  const catalogue = useSsiSiteIndex(Boolean(account.data));
  // The buddy list rides along with the dive number in one `get_divelog`. The
  // screen never waits on it: a dive can go up without buddies, so a slow or
  // failed read costs a section, not the sync.
  const logbook = useSsiLogbook(Boolean(account.data));
  const sync = useSyncDiveToSsi();

  const dive = diveQuery.data;
  const profile = profileQuery.data;
  const site = useMemo(
    () => (dive ? sites.find((entry) => entry.uuid === dive.siteUuid) : undefined),
    [dive, sites],
  );

  // The dive's own position, in the degrees the SSI catalogue uses. Null when
  // the dive has no site, or its site has no coordinates - then there is
  // nothing to preselect from and the diver searches.
  const position = useMemo(
    () =>
      site?.hasGps ? { lat: udegToDegrees(site.latUdeg), lon: udegToDegrees(site.lonUdeg) } : null,
    [site],
  );
  const nearest = useSsiNearestSite(catalogue.data, position?.lat ?? null, position?.lon ?? null);

  const [sitePickerOpen, setSitePickerOpen] = useState(false);

  const form = useForm({
    defaultValues: { site: null as SsiSite | null, buddies: [] as SsiBuddy[] },
    validators: {
      onSubmit: ({ value }) =>
        value.site === null
          ? { fields: { site: t('ssiSync.pickSite') } }
          : undefined,
    },
    onSubmit: async ({ value }) => {
      if (!dive || !profile || value.site === null) {
        return;
      }
      try {
        const result = await sync.mutateAsync({
          dive,
          profile,
          site,
          ssiSiteId: value.site.id,
          ssiBuddyIds: value.buddies.map((buddy) => buddy.id),
        });
        if (!result.tagged) {
          // Not sent again: only the mark that it was sent is missing here.
          const { retry } = result;
          const untagged = (error: unknown) =>
            confirm({
              title: t('ssiSync.uploaded'),
              message: errorText(error),
              action: t('common.tryAgain'),
              onConfirm: () => void retry().then(() => router.back(), untagged),
              onCancel: () => router.back(),
            });
          untagged(result.error);
          return;
        }
        operationSucceeded();
        router.back();
      } catch (caught) {
        alertFailure(t('ssiSync.failed'), caught);
      }
    },
  });

  // Fill from the position once. Doing it on every render of the nearest-site
  // memo would undo the diver's own choice the moment they made one.
  const autoFilled = useRef(false);
  useEffect(() => {
    if (nearest !== null && !autoFilled.current) {
      autoFilled.current = true;
      form.setFieldValue('site', nearest.site);
    }
  }, [nearest, form]);

  // The keychain read is fast but not instant, and until it lands there is no
  // telling whether this screen is a sign-in prompt or a catalogue download.
  if (account.isPending) {
    return <StatusView kind="loading" title={t('dive.opening')} />;
  }

  if (!account.data) {
    return (
      <StatusView
        kind="empty"
        title={t('ssiSync.notSignedIn')}
        description={t('ssiSync.notSignedInDetail')}
        systemImage="person.crop.circle.badge.questionmark"
      />
    );
  }

  const failure = diveQuery.error ?? profileQuery.error;
  if (failure) {
    return (
      <StatusView
        kind="error"
        title={t('dive.notFound')}
        description={errorText(failure)}
        systemImage="questionmark.circle"
      />
    );
  }

  if (!dive || !profile) {
    return <StatusView kind="loading" title={t('dive.opening')} />;
  }

  if (catalogue.isError) {
    return (
      <StatusView
        kind="error"
        title={t('ssiSync.noCatalogue')}
        description={`${errorText(catalogue.error)} ${t('ssiSync.noSearch')}`}
        systemImage="exclamationmark.triangle"
        actionLabel={t('common.tryAgain')}
        onAction={() => void catalogue.refetch()}
      />
    );
  }

  if (catalogue.isPending) {
    return (
      <StatusView
        kind="loading"
        title={t('ssiBrowser.downloading')}
        description={t('ssiSync.catalogueDetail')}
      />
    );
  }

  const row = toDiveRow(dive, units);

  return (
    <form.Field name="site">
      {(field) => (
        <ScrollView
          style={{ backgroundColor: theme.background }}
          contentContainerStyle={styles.content}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <FormSection title={t('common.dive')}>
              <FormValueRow label={t('common.date')} value={`${row.dateText} ${row.timeText}`} />
              <FormValueRow label={t('dive.field.maxDepth')} value={formatDepth(dive.maxDepthMm, units)} />
              <FormValueRow label={t('dive.field.duration')} value={formatDuration(dive.durationSec)} />
              <FormValueRow label={t('ssiSync.siteHere')} value={dive.siteName || '-'} />
            </FormSection>

            <FormSection
              title={t('ssiSync.site')}
              footer={
                field.state.value !== null &&
                nearest !== null &&
                field.state.value.id === nearest.site.id
                  ? t('ssiSync.nearest', { distance: formatDistance(nearest.distanceMeters) })
                  : position === null
                    ? t('ssiSync.choose')
                    : t('ssiSync.searched')
              }
            >
              <FormButtonRow
                label={field.state.value?.name ?? t('ssiSync.select')}
                value={field.state.value ? t('ssiSync.change') : t('download.choose')}
                onPress={() => setSitePickerOpen(true)}
              />
              <SsiSitePicker
                visible={sitePickerOpen}
                position={position}
                onClose={() => setSitePickerOpen(false)}
                onSelect={(selected) => {
                  autoFilled.current = true;
                  field.handleChange(selected);
                  setSitePickerOpen(false);
                }}
              />

              {fieldError(field.state.meta.errors) ? (
                <Text style={[styles.error, { color: theme.danger }]}>
                  {fieldError(field.state.meta.errors)}
                </Text>
              ) : null}
            </FormSection>

            <form.Field name="buddies">
              {(buddyField) => (
                <SsiBuddyPicker
                  logbook={logbook}
                  selected={buddyField.state.value}
                  onChange={buddyField.handleChange}
                />
              )}
            </form.Field>
          </View>

          <View style={styles.footer}>
            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) =>
                isSubmitting ? (
                  <View style={styles.pending}>
                    <ActivityIndicator />
                    <Text style={{ color: theme.textSecondary }}>{t('ssiSync.sending')}</Text>
                  </View>
                ) : (
                  <FormButtonRow
                    label={isSyncedToSsi(dive) ? t('ssiSync.again') : t('dive.ssi.sync')}
                    onPress={() => {
                      if (isSyncedToSsi(dive)) {
                        confirm({
                          title: t('dive.ssi.synced'),
                          message: t('ssiSync.againMessage'),
                          action: t('ssiSync.again'),
                          onConfirm: () => void form.handleSubmit(),
                        });
                        return;
                      }
                      void form.handleSubmit();
                    }}
                  />
                )
              }
            </form.Subscribe>
          </View>
        </ScrollView>
      )}
    </form.Field>
  );
}

function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.six,
  },
  header: {
    gap: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.two,
  },
  footer: {
    paddingTop: Spacing.four,
  },
  error: {
    fontSize: 15,
  },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
});
