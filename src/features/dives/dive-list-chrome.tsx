// AI-generated (Claude)
// What is around the dive list: the navigation bar's title, search field and actions.
//
// On a tablet the list is the sidebar (`pane`), beside the stack rather than in it. It gets
// no navigation bar there, so it draws the bar's contents itself, see
// components/pane-header.tsx.
import { Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { HeaderActions, type HeaderActionProps } from '@/components/header-action';
import { PaneHeader } from '@/components/pane-header';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';

export function DiveListChrome({
  pane,
  title = t('nav.dives'),
  actions,
  history = false,
  search = false,
  query,
  onQueryChange,
  children,
}: {
  pane: boolean;
  title?: string;
  actions?: HeaderActionProps[];
  /** Undo and redo in the header. */
  history?: boolean;
  search?: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const placeholder = t('diveList.searchPlaceholder');
  if (pane) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <PaneHeader
          title={title}
          actions={actions ?? []}
          history={history}
          search={
            search || query !== ''
              ? { value: query, onChangeText: onQueryChange, placeholder }
              : undefined
          }
        />
        {children}
      </View>
    );
  }
  return (
    <>
      {/* Spelled out because a window narrowed from the split comes back from the
          placeholder's options, see (tabs)/dives/index.tsx. */}
      <Stack.Screen options={{ title, headerLargeTitle: true }} />
      {/* Also shown over the loading skeleton: the search field makes the navigation
          bar taller, so adding it only once the dives are in would shift the list. */}
      {search ? (
        <Stack.SearchBar
          placeholder={placeholder}
          textColor={theme.text}
          hintTextColor={theme.textSecondary}
          headerIconColor={theme.text}
          autoCapitalize="none"
          onChangeText={(event) => onQueryChange(event.nativeEvent.text)}
          onCancelButtonPress={() => onQueryChange('')}
        />
      ) : null}
      {actions ? <HeaderActions actions={actions} history={history} /> : null}
      {children}
    </>
  );
}
