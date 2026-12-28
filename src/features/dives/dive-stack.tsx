// AI-generated (Claude)
// The screens of a dive, which open in three stacks: from the dive list, from a dive site
// and from a chart. A dive stays in the stack it was opened in, with its editor, its SSI
// sync, its trip and its equipment, so that Back returns to where the diver came from
// rather than to another tab.
//
// What the three have in common is here: which routes there are and how they look, and which
// stack a screen is in. The route files themselves only name the screen.
import { Stack } from 'expo-router';
import { createContext, useContext, type ReactNode } from 'react';

import { t } from '@/i18n';

const STACKS = {
  dives: { dive: '/dives', site: '/dives/site' },
  sites: { dive: '/sites/dive', site: '/sites' },
  statistics: { dive: '/statistics/dive', site: '/statistics/site' },
} as const;

/** Where this stack has a dive and a dive site: `${dive}/12`, `${dive}/edit/12`. */
export type DiveStack = (typeof STACKS)[keyof typeof STACKS];

const DiveStackContext = createContext<DiveStack | null>(null);

/** Around the layout of a stack that shows dives. */
export function DiveStackProvider({
  name,
  children,
}: {
  name: keyof typeof STACKS;
  children: ReactNode;
}) {
  return <DiveStackContext.Provider value={STACKS[name]}>{children}</DiveStackContext.Provider>;
}

export function useDiveStack(): DiveStack {
  const stack = useContext(DiveStackContext);
  if (!stack) {
    throw new Error('useDiveStack outside a stack that shows dives');
  }
  return stack;
}

/**
 * The routes of a dive in a layout, under `prefix` in its folder. An array, since a layout
 * takes nothing but screens.
 */
export function diveScreens(prefix: '' | 'dive/') {
  return [
    <Stack.Screen
      key="dive"
      name={`${prefix}[id]`}
      options={{ title: t('nav.dive'), headerLargeTitle: false }}
    />,
    <Stack.Screen
      key="edit"
      name={`${prefix}edit/[id]`}
      options={{ title: t('nav.editDive'), headerLargeTitle: false }}
    />,
    <Stack.Screen
      key="ssi"
      name={`${prefix}ssi/[id]`}
      options={{ title: t('nav.syncToSsi'), headerLargeTitle: false }}
    />,
    <Stack.Screen
      key="trip"
      name={`${prefix}trip/[id]`}
      options={{
        title: t('nav.trip'),
        headerLargeTitle: false,
        headerBackButtonDisplayMode: 'minimal',
      }}
    />,
    <Stack.Screen
      key="trip-edit"
      name={`${prefix}trip/edit/[id]`}
      options={{ title: t('nav.editTrip'), headerLargeTitle: false }}
    />,
    <Stack.Screen
      key="trip-pick"
      name={`${prefix}trip/pick`}
      options={{
        title: t('nav.addToTrip'),
        headerLargeTitle: false,
        // Spelled out: a stack may show its first screen without a transition.
        animation: 'default',
        presentation: 'formSheet',
        sheetGrabberVisible: true,
        sheetAllowedDetents: [0.6, 1],
      }}
    />,
  ];
}
