// AI-generated (Claude)
// Which chart the configurable statistics show. The configuration lives in settings.json,
// so the last chart survives a restart, and each change goes through StatsState in C++:
// what comes back is what to keep.

import { useCallback } from 'react';

import { statsChart } from '../../modules/ssrf-core/src';
import type { StatsChartChange, StatsChartConfigInput } from '@/models';
import { DEFAULT_STATS_CONFIG } from '@/models/stats-chart-config';
import { phoneFriendlyChart } from '@/models/stats-chart-words';
import { coreUnits } from '@/models/units';
import { useSettings, useUpdateSettings } from '@/queries/settings';

/** Sets and changes the configuration. Synchronous, as every call into the core is. */
export function useChartConfig() {
  const settings = useSettings();
  const { mutate } = useUpdateSettings();
  const config: StatsChartConfigInput = settings.statsChart ?? DEFAULT_STATS_CONFIG;
  const units = coreUnits(settings.units);

  const setConfig = useCallback(
    (input: StatsChartConfigInput) => {
      const result = statsChart({ config: input, units, plot: false });
      mutate({ statsChart: result.config });
    },
    [units, mutate],
  );

  const change = useCallback(
    (next: StatsChartChange) => {
      const result = statsChart({ config, change: next, units, plot: false });
      const friendly = phoneFriendlyChart(next, result.config, result.options);
      const settled = friendly
        ? statsChart({
            config: result.config,
            change: { kind: 'chart', value: friendly },
            units,
            plot: false,
          }).config
        : result.config;
      mutate({ statsChart: settled });
    },
    [config, units, mutate],
  );

  return { config, setConfig, change };
}
