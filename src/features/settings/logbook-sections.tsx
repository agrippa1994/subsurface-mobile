// AI-generated (Claude)
// The sections of Settings on the logbook: what is in it, and how dives get in and out.
import { useRouter } from 'expo-router';
import { Alert, Platform } from 'react-native';

import { ActionRow, Section, ValueRow } from '@/components/native-rows';
import { useTransfer } from '@/features/transfer/use-transfer';
import { t } from '@/i18n';
import { alertFailure, confirm } from '@/lib/alerts';
import { operationSucceeded } from '@/lib/haptics';
import { useDives, useSites, useTrips } from '@/queries/logbook';
import { useUngroupDives } from '@/queries/logbook-mutations';
import { useForgetComputers, useRememberedComputers } from '@/queries/settings';

import { settingsIcon } from './settings-icon';

export function LogbookSection() {
  const { data: dives = [] } = useDives();
  const { data: sites = [] } = useSites();
  const { data: trips = [] } = useTrips();
  const ungroupInLog = useUngroupDives();

  /**
   * Takes every dive out of its trip, after confirming. Trips a build that still
   * autogrouped wrote into the logbook cannot be told from ones the user made in desktop
   * Subsurface (see trips.cpp, ungroup_dives), so this removes all of them and says so
   * before it does.
   */
  const ungroup = () => {
    if (trips.length === 0) {
      Alert.alert(t('settingsScreen.noTrips'), t('settingsScreen.noTripsMessage'));
      return;
    }
    confirm({
      title: t('settingsScreen.ungroupAll'),
      message: t('settingsScreen.ungroupMessage', { count: trips.length }),
      action: t('settingsScreen.ungroup'),
      destructive: true,
      onConfirm: () =>
        ungroupInLog.mutate(undefined, {
          onSuccess: () => operationSucceeded(),
          onError: (error) => alertFailure(t('settingsScreen.ungroupFailed'), error),
        }),
    });
  };

  return (
    <Section title={t('common.logbook')}>
      <ValueRow inline label={t('common.dives')} value={String(dives.length)} />
      <ValueRow inline label={t('common.diveSites')} value={String(sites.length)} />
      <ValueRow inline label={t('common.trips')} value={String(trips.length)} />
      <ActionRow
        label={t('settingsScreen.ungroupAll')}
        icon={settingsIcon('trash')}
        destructive
        onPress={ungroup}
      />
    </Section>
  );
}

export function TransferSection() {
  const router = useRouter();
  const transfer = useTransfer();
  const remembered = useRememberedComputers();
  const forgetComputers = useForgetComputers();

  // Fingerprints stay: they are in the logbook, and they belong to the dives.
  const forget = () =>
    confirm({
      title: t('settingsScreen.forgetTitle'),
      message: t('settingsScreen.forgetMessage'),
      action: t('common.forget'),
      destructive: true,
      onConfirm: forgetComputers,
    });

  return (
    <Section
      title={t('settingsScreen.transfer')}
      footer={
        Platform.OS === 'ios'
          ? t('settingsScreen.transferIos')
          : t('settingsScreen.transferAndroid')
      }>
      <ActionRow
        label={t('common.downloadFromComputer')}
        icon={settingsIcon('arrow.down.circle')}
        opens
        onPress={() => router.push('/settings/download')}
      />
      <ActionRow
        label={t('settingsScreen.importDives')}
        icon={settingsIcon('square.and.arrow.down')}
        disabled={transfer.busy}
        onPress={transfer.importFile}
      />
      <ActionRow
        label={t('settingsScreen.exportAndShare')}
        icon={settingsIcon('square.and.arrow.up')}
        disabled={transfer.busy}
        onPress={transfer.shareLogbook}
      />
      <ActionRow
        label={t('settingsScreen.exportBackup')}
        icon={settingsIcon('square.and.arrow.up')}
        disabled={transfer.busy}
        onPress={transfer.shareBackup}
      />
      <ActionRow
        label={t('settingsScreen.openLogbook')}
        icon={settingsIcon('folder')}
        destructive
        disabled={transfer.busy}
        onPress={transfer.openLogbook}
      />
      <ActionRow
        label={t('settingsScreen.forgetComputers')}
        icon={settingsIcon('trash')}
        destructive
        disabled={remembered.length === 0}
        onPress={forget}
      />
    </Section>
  );
}
