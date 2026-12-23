// AI-generated (Claude)
// The configurable chart, minus its rendering: which chart, what it is allowed to
// become, and the dives behind what was tapped.
//
// All the screens of the stack read the same configuration (queries/stats-config.ts), so a
// change in the builder redraws the chart behind it.

import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import type { StatsChart, StatsChartConfig } from '@/models';
import { errorText } from '@/models/errors';
import { dotTitle, selectionReadout, type ChartSelection } from '@/models/stats-chart-readout';
import { foldSeries } from '@/models/stats-chart-series';
import { useDives, useStatsChart } from '@/queries/logbook';
import { useSettings } from '@/queries/settings';
import { useChartConfig } from '@/queries/stats-config';

import { useStatisticsContext } from './statistics-context';

export type ChartScreen = ReturnType<typeof useChartScreen>;

export function useChartScreen() {
  const router = useRouter();
  const { filter, setBehind } = useStatisticsContext();
  const { units } = useSettings();
  const { config, change } = useChartConfig();
  const query = useStatsChart(config, filter, units);
  const [selected, setSelected] = useState<{ chart: StatsChart; selection: ChartSelection } | null>(null);

  const result = query.data;
  const chart: StatsChart | null = useMemo(() => (result?.chart ? foldSeries(result.chart) : null), [result]);
  // A selection is indexed into its chart, so a new chart starts with none.
  const selection = selected && selected.chart === chart ? selected.selection : null;
  const setSelection = useCallback(
    (next: ChartSelection) => setSelected(chart ? { chart, selection: next } : null),
    [chart],
  );

  const { data: allDives } = useDives();
  const readout = useMemo(() => {
    const read = chart ? selectionReadout(chart, selection) : null;
    if (!read || selection?.kind !== 'point') {
      return read;
    }
    // A dot is one dive, and worth naming.
    const dive = allDives?.find((candidate) => candidate.id === read.dives[0]);
    return dive ? { ...read, title: dotTitle(dive.siteName, dive.when) } : read;
  }, [chart, selection, allDives]);

  const showDives = useCallback(
    (title: string, ids: readonly number[]) => {
      if (ids.length === 1) {
        router.push(`/statistics/dive/${ids[0]}`);
        return;
      }
      setBehind({ title, ids });
      router.push('/statistics/dives');
    },
    [router, setBehind],
  );

  return {
    config: result?.config ?? (config as StatsChartConfig),
    options: result?.options ?? null,
    dives: result?.dives ?? 0,
    chart,
    selection,
    setSelection,
    readout,
    change,
    showDives,
    loading: query.isPending,
    error: query.error ? errorText(query.error) : null,
  };
}
