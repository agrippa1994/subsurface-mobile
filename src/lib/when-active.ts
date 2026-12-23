// AI-generated (Claude)
// Waiting for the app to be in front.
//
// Android hands a file to the app before it brings it back: the app is still paused behind
// the "Open with" chooser. React Native loses an alert that is asked for then - DialogModule
// keeps it for the resume in a helper it makes anew each time - and whoever waits for its
// answer waits forever.

import { AppState, Platform } from 'react-native';

/** Resolves once an alert can be shown: at once, unless Android has the app paused. */
export function whenActive(): Promise<void> {
  if (Platform.OS !== 'android' || AppState.currentState !== 'background') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        subscription.remove();
        resolve();
      }
    });
  });
}
