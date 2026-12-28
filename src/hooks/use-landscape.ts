// AI-generated (Claude)
// Orientation policy, in one place.
//
// On a phone the app is a portrait app everywhere except the dive profile and the charts of
// the statistics, which are worth the whole screen when the device is turned. app.config.ts
// therefore declares every orientation to the platform (the OS will not rotate to an
// orientation the bundle does not list), and the lock in lib/orientation-lock.ts is what
// actually holds the rest of the app upright.
//
// A tablet is used either way up and its window can take any shape, so nothing
// here applies to it: it is never locked, and a wide window means nothing about
// the profile, which opens full screen from a button instead.
import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { useWindowDimensions } from 'react-native';

import { IS_TABLET } from '@/hooks/use-adaptive-layout';
import { allowTurning, holdUpright } from '@/lib/orientation-lock';

/** Holds a phone in portrait. Mounted once, at the root. */
export function usePortraitLock() {
  useEffect(() => {
    if (!IS_TABLET) {
      holdUpright();
    }
  }, []);
}

/**
 * Lets a phone rotate while the calling screen is in front, and returns whether it
 * currently is in landscape. Always false on a tablet, and on a screen that another one
 * covers: it stays mounted, and must not turn what lies over it.
 *
 * The reading comes from the window rather than from the orientation API: it is
 * the dimension the layout is about to use, and it updates in the same render as
 * the rotation, where an orientation event would arrive a frame later.
 */
export function useLandscapeCapable(): boolean {
  const enabled = useIsFocused() && !IS_TABLET;
  const { width, height } = useWindowDimensions();

  useEffect(() => (enabled ? allowTurning() : undefined), [enabled]);

  return enabled && width > height;
}
