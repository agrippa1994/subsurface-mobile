// AI-generated (Claude)
// The statistics screen.
//
// Every number is computed by the core and only labelled here: the tiles by its
// statistics.cpp (src/models/statistics.ts), the charts by the same engine that
// draws the ones the diver builds (src/models/stats-overview.ts). Narrowing to a
// year or a site recomputes in the core rather than filtering the rows in JS.
//
// React Native rather than SwiftUI, for the same reason the dive detail screen
// is: the charts are Skia canvases, and a SwiftUI Form cannot host one.
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { StatusView } from '@/components/status-view';
import { SymbolView } from '@/components/symbol';
import { Spacing } from '@/constants/theme';
import { OverviewChartView } from './overview-chart';
import { useStatisticsContext } from './statistics-context';
import { StatsFilterBar } from './stats-filter-bar';
import { useTheme } from '@/hooks/use-theme';
import { errorText } from '@/models/errors';
import { isFiltered, summaryTiles, type StatTile } from '@/models/statistics';
import { chartHeadline } from '@/models/stats-chart-words';
import { overviewCharts, periodOf } from '@/models/stats-overview';
import { useDives, useStatistics } from '@/queries/logbook';
import { useSettings, useUnits } from '@/queries/settings';
import { t } from '@/i18n';

export function StatisticsScreen() {
  const { filter } = useStatisticsContext();
  const { data: summary, error, isPending } = useStatistics(filter);
  const { data: dives } = useDives();
  const units = useUnits();
  const theme = useTheme();
  const tiles = useMemo(() => (summary ? summaryTiles(summary, units) : []), [summary, units]);

  if (isPending) {
    return <StatusView kind="loading" title={t('common.openingLogbook')} />;
  }

  if (!summary) {
    return (
      <StatusView
        kind="error"
        title={t('statsScreen.unavailable')}
        description={errorText(error)}
        systemImage="exclamationmark.triangle"
      />
    );
  }

  // The log itself, as opposed to a filter that matches nothing.
  if (dives?.length === 0) {
    return (
      <StatusView
        kind="empty"
        title={t('statsScreen.empty')}
        description={t('statsScreen.emptyDetail')}
        systemImage="chart.bar"
      />
    );
  }


  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic">
      <View style={styles.tiles}>
        {tiles.map((tile) => (
          <Tile key={tile.key} tile={tile} />
        ))}
      </View>

      <ExploreRow />

      <StatsFilterBar />

      {isFiltered(filter) && summary.matched === 0 ? (
        <Text style={[styles.note, { color: theme.textSecondary }]}>
          {t('charts.noDivesMatch')}
        </Text>
      ) : null}

      {overviewCharts(periodOf(summary)).map((chart) => (
        <OverviewChartView {...chart} key={chart.key} filter={filter} />
      ))}
    </ScrollView>
  );
}

function Tile({ tile }: { tile: StatTile }) {
  const theme = useTheme();
  return (
    // One element to VoiceOver: read apart, "412" and "Dives" are two
    // announcements that say nothing on their own. The value keeps its single
    // line - it is a number and a unit - but the label and the detail wrap,
    // because at the larger Dynamic Type sizes they no longer fit on one.
    <View
      style={[styles.tile, { backgroundColor: theme.backgroundElement }]}
      accessible
      accessibilityLabel={[tile.label, tile.value, tile.detail].filter(Boolean).join(', ')}>
      <Text style={[styles.tileValue, { color: theme.text }]} numberOfLines={1}>
        {tile.value}
      </Text>
      <Text style={[styles.tileLabel, { color: theme.textSecondary }]}>{tile.label}</Text>
      {tile.detail !== '' ? (
        <Text style={[styles.tileDetail, { color: theme.textSecondary }]}>{tile.detail}</Text>
      ) : null}
    </View>
  );
}

function ExploreRow() {
  const theme = useTheme();
  const router = useRouter();
  const { statsChart } = useSettings();
  const detail = statsChart ? chartHeadline(statsChart) : t('statsScreen.askQuestion');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('statsScreen.explore')}. ${detail}`}
      onPress={() => router.push('/statistics/explore')}
      style={({ pressed }) => [
        styles.explore,
        { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
      ]}>
      <SymbolView name="chart.xyaxis.line" size={22} tintColor={theme.accent} />
      <View style={styles.exploreText}>
        <Text style={[styles.exploreTitle, { color: theme.text }]}>{t('statsScreen.explore')}</Text>
        <Text style={[styles.tileLabel, { color: theme.textSecondary }]} numberOfLines={2}>
          {detail}
        </Text>
      </View>
      <SymbolView name="chevron.right" size={13} tintColor={theme.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.two,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  tile: {
    flexGrow: 1,
    // Not flexBasis: Yoga works out its percentage once, and a turned tablet keeps the old width.
    width: '45%',
    borderRadius: 12,
    padding: Spacing.three,
    gap: Spacing.half,
  },
  tileValue: {
    fontSize: 24,
    fontWeight: '600',
  },
  tileLabel: {
    fontSize: 13,
  },
  tileDetail: {
    fontSize: 12,
  },
  explore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: 12,
    padding: Spacing.three,
    marginTop: Spacing.two,
  },
  exploreText: {
    flex: 1,
    gap: Spacing.half,
  },
  exploreTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  note: {
    fontSize: 14,
    marginTop: Spacing.two,
  },
});
