// AI-generated (Claude)
// Who was along, for a dive going up to SSI.

import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { FormSection } from '@/components/form';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { errorText } from '@/models/errors';
import {
  describeSsiBuddy,
  searchSsiBuddies,
  suggestedSsiBuddies,
  type SsiBuddy,
} from '@/models/ssi/buddies';
import { isSearchable, type useSsiLogbook } from '@/queries/ssi';
import { t } from '@/i18n';

/**
 * The buddy picker: SSI's own buddy list, tapped to add and tapped again to
 * remove.
 *
 * It deliberately ignores this app's `dive.buddy` field. That is free text and
 * SSI files buddies by id, and the two logbooks share no identity - a name that
 * happens to match is a coincidence, not a person, and guessing wrong would
 * attach a stranger to the dive.
 */
export function SsiBuddyPicker({
  logbook,
  selected,
  onChange,
}: {
  /** The buddy list comes with the diver's SSI logbook. */
  logbook: ReturnType<typeof useSsiLogbook>;
  selected: SsiBuddy[];
  onChange: (buddies: SsiBuddy[]) => void;
}) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const buddies = logbook.data?.buddies ?? [];

  const chosen = new Set(selected.map((buddy) => buddy.id));
  // Search once there is something to search for, otherwise the head of the
  // list, which is the favourites.
  const offered = (
    isSearchable(query) ? searchSsiBuddies(buddies, query) : suggestedSsiBuddies(buddies)
  ).filter((buddy) => !chosen.has(buddy.id));

  return (
    <FormSection
      title={t('ssiSync.buddies')}
      footer={t('ssiSync.buddiesFooter')}>
      {selected.length > 0 ? (
        <View style={styles.chips}>
          {selected.map((buddy) => (
            <BuddyChip
              key={buddy.id}
              buddy={buddy}
              selected
              onPress={() => onChange(selected.filter((entry) => entry.id !== buddy.id))}
            />
          ))}
        </View>
      ) : null}

      {logbook.isPending ? (
        <View style={styles.pending}>
          <ActivityIndicator />
          <Text style={{ color: theme.textSecondary }}>{t('ssiSync.loadingBuddies')}</Text>
        </View>
      ) : logbook.error ? (
        <View style={styles.pending}>
          <Text style={[styles.error, { color: theme.danger }]}>
            {errorText(logbook.error)}
          </Text>
          <Pressable onPress={() => void logbook.refetch()} accessibilityRole="button">
            <Text style={{ color: theme.accent }}>{t('common.tryAgain')}</Text>
          </Pressable>
        </View>
      ) : buddies.length === 0 ? (
        <Text style={{ color: theme.textSecondary }}>
          {t('ssiSync.noBuddies')}
        </Text>
      ) : (
        <>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('ssiSync.searchBuddies')}
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="words"
            autoCorrect={false}
            style={[styles.search, { backgroundColor: theme.background, color: theme.text }]}
          />
          {offered.length === 0 ? (
            <Text style={{ color: theme.textSecondary }}>
              {isSearchable(query)
                ? t('ssiSync.noBuddyMatch', { query: query.trim() })
                : t('ssiSync.allBuddies')}
            </Text>
          ) : (
            <View style={styles.chips}>
              {offered.map((buddy) => (
                <BuddyChip
                  key={buddy.id}
                  buddy={buddy}
                  hint={describeSsiBuddy(buddy)}
                  onPress={() => onChange([...selected, buddy])}
                />
              ))}
            </View>
          )}
        </>
      )}
    </FormSection>
  );
}

/**
 * One tappable buddy. Local rather than the shared `SuggestionChips`, which
 * keys and identifies its entries by their label - two buddies may genuinely
 * share a name, and picking one of them by string would pick the wrong person.
 */
function BuddyChip({
  buddy,
  hint,
  selected = false,
  onPress,
}: {
  buddy: SsiBuddy;
  hint?: string;
  selected?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        (selected ? t('ssiSync.removeBuddy', { name: buddy.name }) : t('ssiSync.addBuddy', { name: buddy.name })) +
        (buddy.pro ? `, ${t('ssiSync.pro')}` : '')
      }
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: pressed || selected ? theme.backgroundSelected : theme.background,
          borderColor: theme.separator,
        },
      ]}>
      <BuddyAvatar buddy={buddy} />
      <View style={styles.chipBody}>
        <View style={styles.chipLine}>
          <Text style={[styles.chipText, { color: theme.text }]}>{buddy.name}</Text>
          {buddy.pro ? (
            <Text style={[styles.proBadge, { color: theme.accent, borderColor: theme.accent }]}>
              PRO
            </Text>
          ) : null}
          {selected ? (
            <Text style={[styles.chipText, { color: theme.textSecondary }]}>x</Text>
          ) : null}
        </View>
        {hint ? (
          <Text style={[styles.chipHint, { color: theme.textSecondary }]}>{hint}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/**
 * The buddy's photo, or their initials. Most SSI accounts have no picture, so
 * the fallback is the common case and has to look deliberate rather than
 * broken - and it still tells two buddies apart at a glance.
 */
function BuddyAvatar({ buddy }: { buddy: SsiBuddy }) {
  const theme = useTheme();

  if (buddy.avatarUrl !== '') {
    return (
      <Image
        source={{ uri: buddy.avatarUrl }}
        style={[styles.avatar, { backgroundColor: theme.backgroundSelected }]}
        contentFit="cover"
        accessibilityIgnoresInvertColors
      />
    );
  }

  return (
    <View
      style={[
        styles.avatar,
        styles.avatarFallback,
        { backgroundColor: theme.backgroundSelected },
      ]}>
      <Text style={[styles.avatarInitials, { color: theme.textSecondary }]}>
        {initialsOf(buddy.name)}
      </Text>
    </View>
  );
}

/** Up to two initials: "Anna Berger" reads as AB, a one-word name as its first. */
function initialsOf(name: string): string {
  const letters = name
    .split(/\s+/)
    .filter((part) => part !== '')
    .map((part) => part[0].toLocaleUpperCase());
  return letters.length <= 1 ? letters.join('') : `${letters[0]}${letters[letters.length - 1]}`;
}

const styles = StyleSheet.create({
  search: {
    borderRadius: Spacing.two,
    fontSize: 17,
    paddingVertical: Spacing.one,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Spacing.four,
    borderWidth: StyleSheet.hairlineWidth,
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  chipBody: {
    gap: Spacing.half,
  },
  chipLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  chipText: {
    fontSize: 15,
  },
  chipHint: {
    fontSize: 12,
  },
  proBadge: {
    borderRadius: Spacing.half,
    borderWidth: StyleSheet.hairlineWidth,
    fontSize: 10,
    fontWeight: '600',
    paddingHorizontal: Spacing.half,
  },
  avatar: {
    borderRadius: Spacing.four,
    height: 28,
    width: 28,
  },
  avatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 11,
    fontWeight: '600',
  },
  error: {
    fontSize: 15,
  },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
});
