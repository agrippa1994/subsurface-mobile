// AI-generated (Claude)
// One chart of the statistics overview: its title, a line that reads the bar under the
// finger, and the chart, drawn as in Explore.
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { StatsChartView } from '@/components/stats-chart';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import type { StatsChart } from '@/models';
import { errorText } from '@/models/errors';
import type { StatsFilterInput } from '@/models/statistics';
import type { ChartSelection } from '@/models/stats-chart-readout';
import { barLines, hasBars, type OverviewChart } from '@/models/stats-overview';
import { useStatsChart } from '@/queries/logbook';
import { useUnits } from '@/queries/settings';

const HEIGHT = 200;

export function OverviewChartView({
  title,
  hint,
  empty,
  config,
  filter,
}: OverviewChart & { filter: StatsFilterInput }) {
  const { data, error } = useStatsChart(config, filter, useUnits());
  const [selected, setSelected] = useState<{ chart: StatsChart; selection: ChartSelection } | null>(
    null,
  );
  const chart = data?.chart ?? null;
  const lines = useMemo(() => (chart ? barLines(chart) : []), [chart]);
  // A selection is a place in its chart, so a new chart starts with none.
  const selection = selected && selected.chart === chart ? selected.selection : null;
  const drawn = chart !== null && hasBars(chart);
  const read = selection?.kind === 'item' ? lines[selection.item] : null;

  return (
    <View style={styles.container}>
      <ThemedText type="smallBold">{title}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
        {read ?? (drawn ? hint : ' ')}
      </ThemedText>
      {data && drawn ? (
        <StatsChartView
          chart={chart}
          config={data.config}
          height={HEIGHT}
          summary={`${title}. ${lines.join('. ')}`}
          selection={selection}
          onSelect={(next) => setSelected({ chart, selection: next })}
        />
      ) : (
        <View style={styles.empty}>
          <ThemedText type="small" themeColor="textSecondary">
            {error ? errorText(error) : chart ? empty : ''}
          </ThemedText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.half,
    marginTop: Spacing.four,
  },
  empty: {
    height: HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
