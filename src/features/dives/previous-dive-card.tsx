// AI-generated (Claude)
// The "same as last time" card at the top of the dive editor.
//
// On a trip the site, the buddy, the guide, the suit, the tank and the lead
// rarely change between dives, so the card offers the previous dive's values as one-tap
// copies: one tile per kind, plus "Copy all" for the common case of a freshly
// imported dive. A tile only appears when the previous dive has something for
// it, and a copied tile turns into a checkmark so the tap visibly did
// something - the values themselves land further down the form, usually off
// screen.
//
// Nothing is saved here: the copies go into the form, where they can still be
// corrected before Save.

import { SymbolView, type SymbolViewProps } from '@/components/symbol';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { selectionChanged } from '@/lib/haptics';
import { formatGasMix, formatWeight, type Dive, type Units } from '@/models';
import { formatNameList, parseNameList } from '@/models/dive-edit';
import { toDiveRow } from '@/models/dive-list';
import { t } from '@/i18n';

type CopyKind = 'site' | 'buddies' | 'diveguide' | 'suit' | 'cylinders' | 'weights';

type CopyAction = {
  kind: CopyKind;
  label: string;
  value: string;
  symbol: SymbolViewProps['name'];
  run: () => void;
};

export function PreviousDiveCard({
  previous,
  units,
  onCopySite,
  onCopyBuddies,
  onCopyDiveguide,
  onCopySuit,
  onCopyCylinders,
  onCopyWeights,
}: {
  previous: Dive;
  units: Units;
  onCopySite: () => void;
  onCopyBuddies: () => void;
  onCopyDiveguide: () => void;
  onCopySuit: () => void;
  onCopyCylinders: () => void;
  onCopyWeights: () => void;
}) {
  const theme = useTheme();
  const [copied, setCopied] = useState<ReadonlySet<CopyKind>>(new Set());

  const actions: CopyAction[] = (
    [
      {
        kind: 'site',
        label: t('common.site'),
        // A dive without a site has nothing to copy, even if a trip location
        // would give it a title.
        value: previous.siteUuid === 0 ? '' : previous.siteName.trim() || t('sites.unnamed'),
        symbol: 'mappin.and.ellipse',
        run: onCopySite,
      },
      {
        kind: 'buddies',
        label: t('diveForm.buddies'),
        value: formatNameList(parseNameList(previous.buddy)),
        symbol: 'person.2.fill',
        run: onCopyBuddies,
      },
      {
        kind: 'diveguide',
        label: t('dive.field.divemaster'),
        value: formatNameList(parseNameList(previous.diveguide)),
        symbol: 'person.fill.checkmark',
        run: onCopyDiveguide,
      },
      {
        kind: 'suit',
        label: t('dive.field.suit'),
        value: previous.suit.trim(),
        symbol: 'tshirt.fill',
        run: onCopySuit,
      },
      {
        kind: 'cylinders',
        label: t('common.cylinders'),
        value: previous.cylinders
          .map(
            (cylinder) =>
              cylinder.description.trim() ||
              formatGasMix(cylinder.gasmix.o2Permille, cylinder.gasmix.hePermille),
          )
          .join(', '),
        symbol: 'cylinder.fill',
        run: onCopyCylinders,
      },
      {
        kind: 'weights',
        label: t('dive.weights'),
        value:
          previous.weightsystems.length > 0
            ? formatWeight(
                previous.weightsystems.reduce((sum, weight) => sum + weight.weightGrams, 0),
                units,
              )
            : '',
        symbol: 'scalemass.fill',
        run: onCopyWeights,
      },
    ] satisfies CopyAction[]
  ).filter((action) => action.value !== '');

  if (actions.length === 0) {
    return null;
  }

  const copy = (selected: readonly CopyAction[]) => {
    selectionChanged();
    selected.forEach((action) => action.run());
    setCopied((done) => new Set([...done, ...selected.map((action) => action.kind)]));
  };

  const row = toDiveRow(previous, units);
  const allCopied = actions.every((action) => copied.has(action.kind));

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      <View style={styles.header}>
        <SymbolView
          name="clock.arrow.circlepath"
          size={22}
          tintColor={theme.accent}
          fallback={null}
        />
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: theme.text }]}>{t('diveForm.sameAsPrevious')}</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]} numberOfLines={1}>
            {[row.numberText, row.title].filter(Boolean).join(' ')}
          </Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]} numberOfLines={1}>
            {row.dateText}, {row.timeText}
          </Text>
        </View>
        {actions.length > 1 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('diveForm.copyEverything')}
            onPress={() => copy(actions)}
            style={({ pressed }) => [
              styles.allButton,
              { backgroundColor: theme.accent, opacity: pressed ? 0.7 : 1 },
            ]}>
            <Text style={styles.allButtonText}>{allCopied ? t('diveForm.copied') : t('diveForm.copyAll')}</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.tiles}>
        {tileRows(actions).map((rowActions) => (
          <View key={rowActions[0].kind} style={styles.tileRow}>
            {rowActions.map((action) => {
              const done = copied.has(action.kind);
              return (
                <Pressable
                  key={action.kind}
                  accessibilityRole="button"
                  accessibilityLabel={t('diveForm.copyItem', { item: action.label, value: action.value })}
                  accessibilityState={{ checked: done }}
                  onPress={() => copy([action])}
                  style={({ pressed }) => [
                    styles.tile,
                    {
                      backgroundColor: pressed ? theme.backgroundSelected : theme.background,
                      borderColor: done ? theme.accent : theme.separator,
                    },
                  ]}>
                  <View style={styles.tileHeader}>
                    <SymbolView
                      name={done ? 'checkmark.circle.fill' : action.symbol}
                      size={15}
                      tintColor={theme.accent}
                      fallback={null}
                    />
                    <Text style={[styles.tileLabel, { color: theme.accent }]} numberOfLines={1}>
                      {action.label}
                    </Text>
                  </View>
                  <Text style={[styles.tileValue, { color: theme.text }]} numberOfLines={1}>
                    {action.value}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * The tiles split into rows that are as even as possible - four as two pairs,
 * five as three and two - so no tile ends up alone and stretched across the
 * card. Three to a row at most, or a site name has no room left.
 */
function tileRows<T>(items: readonly T[]): T[][] {
  const rowCount = Math.ceil(items.length / 3);
  const perRow = Math.ceil(items.length / rowCount);
  const rows: T[][] = [];
  for (let at = 0; at < items.length; at += perRow) {
    rows.push(items.slice(at, at + perRow));
  }
  return rows;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + Spacing.one,
  },
  headerText: {
    flex: 1,
    gap: Spacing.half,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
  },
  subtitle: {
    fontSize: 13,
  },
  allButton: {
    borderRadius: Spacing.four,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two - Spacing.half,
  },
  allButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  tiles: {
    gap: Spacing.two,
  },
  tileRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  tile: {
    flex: 1,
    borderRadius: Spacing.two + Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.two + Spacing.one,
    paddingVertical: Spacing.two,
    gap: Spacing.one,
  },
  tileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  tileLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  tileValue: {
    fontSize: 15,
  },
});
