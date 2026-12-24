// AI-generated (Claude)
// The top of the dive detail.

import { SymbolView, type SymbolViewProps } from '@/components/symbol';
import { StyleSheet, Text, View } from 'react-native';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Dive } from '@/models';
import { formatDepth, formatTemperature } from '@/models';
import { formatDuration } from '@/models/duration';
import { useUnits } from '@/queries/settings';
import { t } from '@/i18n';

import { spoken } from './rows';

/**
 * Date, number and the three figures a diver looks for first. The site is the
 * navigation title already, so it is not repeated here.
 */
export function Header({
  dive,
  dateText,
  timeText,
  numberText,
}: {
  dive: Dive;
  dateText: string;
  timeText: string;
  numberText: string;
}) {
  const theme = useTheme();
  const units = useUnits();
  const stats: { label: string; value: string; symbol: SymbolViewProps['name'] }[] = [
    {
      label: t('dive.field.maxDepth'),
      value: formatDepth(dive.maxDepthMm, units),
      symbol: 'arrow.down.to.line',
    },
    { label: t('dive.field.duration'), value: formatDuration(dive.durationSec), symbol: 'clock' },
    {
      label: t('dive.field.water'),
      value: dive.waterTempMkelvin > 0 ? formatTemperature(dive.waterTempMkelvin, units) : '-',
      symbol: 'thermometer.medium',
    },
  ];

  return (
    <View style={styles.header}>
      <View style={styles.headerLine}>
        <Text style={[styles.headerDate, { color: theme.textSecondary }]}>
          {t('diveList.spoken.dateAt', { date: dateText, time: timeText })}
        </Text>
        {numberText ? (
          <View style={[styles.badge, { backgroundColor: theme.backgroundSelected }]}>
            <Text
              style={[styles.badgeText, { color: theme.textSecondary }]}
              accessibilityLabel={t('dive.numberSpoken', { number: dive.number })}
            >
              {numberText}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.stats}>
        {stats.map(({ label, value, symbol }) => (
          <View
            key={label}
            style={[styles.stat, { backgroundColor: theme.backgroundElement }]}
            accessible
            accessibilityLabel={spoken(label, value)}
          >
            <SymbolView name={symbol} size={17} tintColor={theme.accent} />
            <Text
              style={[styles.statValue, { color: theme.text }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {value}
            </Text>
            <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: Spacing.three,
  },
  headerLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  headerDate: {
    fontSize: 15,
  },
  badge: {
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  stats: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  stat: {
    flex: 1,
    alignItems: 'flex-start',
    gap: Spacing.one,
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three - Spacing.one,
    paddingVertical: Spacing.three - Spacing.one,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontSize: 12,
  },
});
