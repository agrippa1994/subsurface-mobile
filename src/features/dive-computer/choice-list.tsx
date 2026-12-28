// AI-generated (Claude)
// A list in a sheet to pick one string or device from: there are a few dozen vendors and
// products, which is too many for a menu and too few to need more than a filter.

import { useState, type ReactElement } from 'react';
import { FlatList, StyleSheet, Text } from 'react-native';

import { CheckRow } from '@/components/check-row';
import { SearchField } from '@/components/search-field';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';

export type Choice<T> = { key: string; label: string; detail?: string; value: T };

export function ChoiceList<T>({
  choices,
  selectedKey,
  searchable = true,
  emptyText,
  footer,
  onSelect,
}: {
  choices: readonly Choice<T>[];
  selectedKey?: string;
  searchable?: boolean;
  emptyText?: string;
  /** Under the list: what the connection picker keeps its rescan in. */
  footer?: ReactElement;
  onSelect: (value: T) => void;
}) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase();

  return (
    <>
      {searchable ? (
        <SearchField value={query} onChangeText={setQuery} placeholder={t('common.search')} />
      ) : null}
      <FlatList
        data={choices.filter(({ label }) => label.toLocaleLowerCase().includes(needle))}
        keyExtractor={(choice) => choice.key}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          emptyText ? (
            <Text style={[styles.empty, { color: theme.textSecondary }]}>{emptyText}</Text>
          ) : undefined
        }
        ListFooterComponent={footer}
        renderItem={({ item }) => (
          <CheckRow
            single
            title={item.label}
            detail={item.detail}
            checked={item.key === selectedKey}
            onPress={() => onSelect(item.value)}
          />
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  empty: { padding: Spacing.three, textAlign: 'center' },
});
