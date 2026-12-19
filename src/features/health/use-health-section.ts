// AI-generated (Claude)
// The Apple Health section of Settings: the switch, where the sync stands, a
// "Sync now", and a way to take every dive back out of Health.

import { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Linking } from 'react-native';

import {
  canWriteHealth,
  isHealthAvailable,
  requestHealthAuthorization,
} from '../../../modules/dive-health/src';
import { operationFailed, operationSucceeded, warned } from '@/lib/haptics';
import {
  enableHealth,
  removeAllFromHealth,
  syncHealth,
  useHealthSyncStatus,
} from '@/lib/health/health-sync';
import { formatInstant } from '@/models/date-format';
import { describeError } from '@/models/errors';
import { useGradientFactors, useSettings, useUpdateSettings } from '@/queries/settings';
import { t } from '@/i18n';

export type HealthSection = {
  /** False on a device without Health (some iPads); the section is then hidden. */
  available: boolean;
  on: boolean;
  setOn: (on: boolean) => void;
  /** e.g. "Syncing 12 of 140...", "Up to date", "No access: allow it in the Health app". */
  status: string;
  /** e.g. "Today, 14:02", or "Never". */
  lastSync: string;
  busy: boolean;
  syncNow: () => void;
  removeAll: () => void;
};

export function useHealthSection(): HealthSection {
  const { appleHealth } = useSettings();
  const update = useUpdateSettings();
  const gf = useGradientFactors();
  const sync = useHealthSyncStatus();
  const available = isHealthAvailable();
  // Access can be withdrawn in the Health app while this one is in the background.
  const [canWrite, setCanWrite] = useState(() => canWriteHealth());
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setCanWrite(canWriteHealth());
      }
    });
    return () => subscription.remove();
  }, []);

  const [removing, setRemoving] = useState(false);

  const setOn = useCallback(
    (on: boolean) => {
      if (!on) {
        enableHealth(false);
        void update.mutateAsync({ appleHealth: false }).catch((error) => {
          enableHealth(true);
          Alert.alert(t('health.failed'), describeError(error).message);
        });
        return;
      }
      void (async () => {
        try {
          const granted = await requestHealthAuthorization();
          setCanWrite(granted);
          if (!granted) {
            warned();
            Alert.alert(t('health.noAccessTitle'), t('health.noAccessMessage'), [
              { text: t('ui.cancel'), style: 'cancel' },
              {
                text: t('health.openHealth'),
                onPress: () => void Linking.openURL('x-apple-health://'),
              },
            ]);
            return;
          }
          await update.mutateAsync({ appleHealth: true });
        } catch (error) {
          operationFailed();
          Alert.alert(t('health.failed'), describeError(error).message);
        }
      })();
    },
    [update],
  );

  const syncNow = useCallback(() => {
    void syncHealth(gf).then((ok) => (ok ? operationSucceeded() : operationFailed()));
  }, [gf]);

  const removeAll = useCallback(() => {
    warned();
    Alert.alert(t('health.removeTitle'), t('health.removeMessage'), [
      { text: t('ui.cancel'), style: 'cancel' },
      {
        text: t('health.remove'),
        style: 'destructive',
        onPress: () => {
          setRemoving(true);
          void (async () => {
            try {
              const count = await removeAllFromHealth(() =>
                update.mutateAsync({ appleHealth: false }).catch((error) => {
                  enableHealth(appleHealth);
                  throw error;
                }),
              );
              operationSucceeded();
              Alert.alert(t('health.removedTitle'), t('health.removedMessage', { count }));
            } catch (error) {
              operationFailed();
              Alert.alert(t('health.failed'), describeError(error).message);
            } finally {
              setRemoving(false);
            }
          })();
        },
      },
    ]);
  }, [appleHealth, update]);

  let status: string;
  if (removing) {
    status = t('health.status.removing');
  } else if (!appleHealth) {
    status = t('health.status.off');
  } else if (!canWrite) {
    status = t('health.status.noAccess');
  } else if (sync.running) {
    status =
      sync.progress && sync.progress.total > 0
        ? t('health.status.syncingProgress', {
            done: sync.progress.done,
            total: sync.progress.total,
          })
        : t('health.status.syncing');
  } else if (sync.error) {
    status = t('health.status.error', { error: sync.error });
  } else if (sync.last && sync.last.failed > 0) {
    status = t('health.status.failed', { count: sync.last.failed });
  } else if (sync.last?.conflicts) {
    status = t('health.status.conflicts', { count: sync.last.conflicts });
  } else if (sync.last?.incomplete) {
    status = t('health.status.incomplete', { count: sync.last.incomplete });
  } else if (sync.last && sync.last.elsewhere > 0) {
    status = t('health.status.elsewhere', { count: sync.last.elsewhere });
  } else if (sync.last) {
    status = t('health.status.upToDate');
  } else {
    status = t('health.status.waiting');
  }

  return {
    available,
    on: appleHealth,
    setOn,
    status,
    lastSync: sync.lastSyncAt === null ? t('gitScreen.never') : formatInstant(sync.lastSyncAt),
    busy: sync.running || removing || update.isPending,
    syncNow,
    removeAll,
  };
}
