// AI-generated (Claude)
// The React side of src/lib/logbook-persist.ts.

import { useEffect, useSyncExternalStore } from 'react';
import { Alert, AppState } from 'react-native';

import { recordProblem } from '@/lib/diagnostics';
import { t } from '@/i18n';
import { describeError, formatErrorLine } from '@/models/errors';
import { flush, lastPersistError, isSaving, subscribeSaving } from '@/lib/logbook-persist';

/** True between the first unsaved mutation and the write completing. */
export function useSaving(): boolean {
  return useSyncExternalStore(subscribeSaving, isSaving, isSaving);
}

/**
 * A logbook must not be left behind in memory when the app is swiped away, so
 * anything still inside the debounce window is written as the app backgrounds.
 * Nobody is on screen to be told if that write fails, so it goes to the problem
 * log instead of being dropped.
 */
export function useFlushOnBackground(): void {
  useEffect(() => {
    function retry() {
      void flush().catch((error: unknown) => {
        recordProblem('save', error);
        Alert.alert(t('alerts.saveFailed'), formatErrorLine(describeError(error)), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('common.tryAgain'), onPress: retry },
        ]);
      });
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && lastPersistError() !== null) {
        retry();
      } else if (state !== 'active') {
        void flush().catch((error: unknown) => recordProblem('save', error));
      }
    });
    return () => subscription.remove();
  }, []);
}
