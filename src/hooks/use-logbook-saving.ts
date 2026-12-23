// AI-generated (Claude)
// The React side of src/lib/logbook-persist.ts.

import { useEffect } from 'react';
import { Alert, AppState } from 'react-native';

import { recordProblem } from '@/lib/diagnostics';
import { t } from '@/i18n';
import { errorText } from '@/models/errors';
import {
  flush,
  hasPendingChanges,
  lastPersistError,
  subscribeSaveFailures,
} from '@/lib/logbook-persist';

/**
 * Says when the logbook could not be written, whichever change asked for it, and offers to
 * try again. Mounted once, at the root: the change is in the log and only the file is
 * behind, so no screen has to deal with it.
 *
 * What is not written yet is tried again as the app leaves the foreground, since a logbook
 * must not be left behind in memory when the app is swiped away. Nobody is there to be told
 * if that fails: it goes to the problem log, and the question waits for the app to be back.
 */
export function useLogbookSaving(): void {
  useEffect(() => {
    let asking = false;
    // Whoever listens below hears of a failure.
    const save = () => void flush().catch(() => undefined);

    const unsubscribe = subscribeSaveFailures((error) => {
      recordProblem('save', error);
      if (asking || AppState.currentState !== 'active') {
        return;
      }
      asking = true;
      const answered = () => {
        asking = false;
      };
      Alert.alert(
        t('alerts.saveFailed'),
        errorText(error),
        [
          { text: t('common.cancel'), style: 'cancel', onPress: answered },
          {
            text: t('common.tryAgain'),
            onPress: () => {
              answered();
              save();
            },
          },
        ],
        { onDismiss: answered },
      );
    });

    // A refresh remounts this hook with a save still pending or failed:
    // the state lives in logbook-persist, so finishing it is all there is.
    if (hasPendingChanges()) save();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || lastPersistError() !== null) save();
    });
    return () => {
      unsubscribe();
      subscription.remove();
    };
  }, []);
}
