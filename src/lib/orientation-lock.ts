// AI-generated (Claude)
// The lock that holds a phone upright. There is one for the whole app and not one for each
// screen, so it goes by how many screens want to turn: while one opens over another there may
// be two of them for a moment, or none.
import * as ScreenOrientation from 'expo-screen-orientation';

let turning = 0;

/** Holds the phone upright, unless a screen lets it turn. */
export function holdUpright(): void {
  if (turning === 0) {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  }
}

/** Lets the phone turn, until what it returns is called. */
export function allowTurning(): () => void {
  turning += 1;
  if (turning === 1) {
    void ScreenOrientation.unlockAsync();
  }
  return () => {
    turning -= 1;
    holdUpright();
  };
}
