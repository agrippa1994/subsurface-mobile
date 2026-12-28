// AI-generated (Claude)
// A place over all screens and their bars, around the navigation in the root layout.
//
// What stands there is part of the app's own view and not presented by UIKit, so whatever
// UIKit presents lies over it, such as a menu or a photo, and can stay when it goes.
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { createStore, useStore } from '@/lib/store';

/** What covers the app now. It is drawn outside its screen: no context of that screen reaches it. */
export const cover = createStore<ReactNode>(null);

export function CoverHost({ children }: { children: ReactNode }) {
  const covering = useStore(cover);
  return (
    <>
      <View style={styles.screens} accessibilityElementsHidden={covering !== null}>
        {children}
      </View>
      {covering}
    </>
  );
}

const styles = StyleSheet.create({ screens: { flex: 1 } });
