// AI-generated (Claude)
// Reading the logbook.
//
// The native module owns the parsed divelog; these queries own nothing but a
// cache of what the last read returned, plus the pending/error state around it.
// Every queryFn is synchronous - the module's calls are blocking JSI calls -
// which is fine, a queryFn may return a value rather than a promise. Query is
// here for invalidation, not for async orchestration.
//
// Two consequences worth knowing before editing this file:
//
//   - `getStatistics` mutates core state (it implements its filter by marking
//     dives `selected`). That is safe only because synchronous queryFns cannot
//     interleave on the JS thread. Do not make these async.
//   - dive ids are process-local and reassigned on every load, so every query
//     below is gated on the log query having succeeded, and a load removes the
//     whole ['log'] subtree rather than invalidating it.

import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import {
  getDive,
  getProfile,
  getStatistics,
  listDives,
  listDiveSites,
  listMergePairs,
  listTrips,
  readSharedDive,
  statsChart,
} from '../../modules/ssrf-core/src';
import type {
  Dive,
  DiveSite,
  DiveSummary,
  MergePair,
  PlotInfo,
  StatsChartConfigInput,
  StatsChartResult,
  StatsFilter,
  StatsSummary,
  Trip,
  Units,
} from '@/models';
import { toStatsFilter, type StatsFilterInput } from '@/models/statistics';
import { chartInWords } from '@/models/stats-chart-bins';
import { logbookQuery, type Logbook } from '@/lib/logbook-load';
import { queryKeys } from '@/lib/query-keys';
import { t } from '@/i18n';
import { sharedDivePath } from '@/lib/shared-dive-file';
import { useGradientFactors } from '@/queries/settings';

export function useLogbook(): UseQueryResult<Logbook> {
  return useQuery(logbookQuery());
}

/** True once a logbook is in the module and its ids are safe to use. */
export function useLogLoaded(): boolean {
  return useLogbook().isSuccess;
}

export function useDives(): UseQueryResult<DiveSummary[]> {
  return useQuery({
    queryKey: queryKeys.dives(),
    queryFn: () => listDives(),
    enabled: useLogLoaded(),
  });
}

export function useSites(): UseQueryResult<DiveSite[]> {
  return useQuery({
    queryKey: queryKeys.sites(),
    queryFn: () => listDiveSites(),
    enabled: useLogLoaded(),
  });
}

export function useTrips(): UseQueryResult<Trip[]> {
  return useQuery({
    queryKey: queryKeys.trips(),
    queryFn: () => listTrips(),
    enabled: useLogLoaded(),
  });
}

/** The neighbouring dives the core would merge. */
export function useMergePairs(): UseQueryResult<MergePair[]> {
  return useQuery({
    queryKey: queryKeys.mergePairs(),
    queryFn: () => listMergePairs(),
    enabled: useLogLoaded(),
  });
}

/**
 * One full dive. The cached list rows carry no notes, suit or cylinders, so
 * anything past the list reads the dive itself.
 */
export function useDive(id: number): UseQueryResult<Dive> {
  return useQuery({
    queryKey: queryKeys.dive(id),
    queryFn: () => getDive(id),
    enabled: useLogLoaded() && Number.isFinite(id),
  });
}

/** The dive in a file `keepSharedDive` kept, as this log would take it. */
export function useSharedDive(file: string): UseQueryResult<Dive> {
  return useQuery({
    queryKey: queryKeys.sharedDive(file),
    queryFn: () => {
      const shared = readSharedDive(sharedDivePath(file));
      if (!shared) throw new Error(t('dive.notFound'));
      return shared.dive;
    },
    enabled: useLogLoaded(),
  });
}

/**
 * How long a profile stays once no screen shows it. It is the one answer worth dropping:
 * up to half a megabyte each, and quick to compute again. Long enough to go back to.
 */
const PROFILE_GC_MS = 5 * 60 * 1000;

/**
 * The plotted profile, computed with the gradient factors from Settings - a
 * change there recomputes rather than redraws, because the ceiling comes out of
 * the core.
 */
export function useProfile(id: number, dcIndex = 0): UseQueryResult<PlotInfo> {
  const gf = useGradientFactors();
  return useQuery({
    queryKey: queryKeys.profile(id, dcIndex, gf),
    queryFn: () => getProfile(id, dcIndex, gf),
    gcTime: PROFILE_GC_MS,
    enabled: useLogLoaded() && Number.isFinite(id),
  });
}

/** One trip's totals, computed by the same statistics.cpp as everything else. */
export function useTripStatistics(tripId: number): UseQueryResult<StatsSummary> {
  const filter = { tripId };
  return useQuery({
    queryKey: queryKeys.statistics(filter),
    queryFn: () => getStatistics(filter),
    enabled: useLogLoaded() && Number.isFinite(tripId),
  });
}

/**
 * "The last 3 months" ends now, and the key cannot say when that was: such an answer
 * is out of date as soon as it is read, so the next screen to ask reads it again.
 */
function statsStaleTime(filter: StatsFilter | undefined): number {
  return filter?.recentMonths ? 0 : Infinity;
}

/**
 * One chart of the configurable statistics. The previous chart stays up while the next
 * is computed, so a change in the builder does not blank what the diver is looking at.
 */
export function useStatsChart(
  config: StatsChartConfigInput,
  input: StatsFilterInput,
  units: Units,
): UseQueryResult<StatsChartResult> {
  const filter = toStatsFilter(input);
  return useQuery({
    queryKey: queryKeys.statsChart(config, filter, units),
    queryFn: () => statsChart({ config, filter, units }),
    // Not in what is cached: the words are the app's language's, which can change.
    select: chartInWords,
    enabled: useLogLoaded(),
    staleTime: statsStaleTime(filter),
    placeholderData: keepPreviousData,
  });
}

/**
 * Fills the cache for another computer's profile, so that useProfile has it the
 * moment the screen asks. Returns the fetch to wait on.
 */
export function usePrepareProfile(id: number): (dcIndex: number) => Promise<PlotInfo> {
  const gf = useGradientFactors();
  const client = useQueryClient();
  return useCallback(
    (dcIndex: number) =>
      client.fetchQuery({
        queryKey: queryKeys.profile(id, dcIndex, gf),
        queryFn: () => getProfile(id, dcIndex, gf),
        gcTime: PROFILE_GC_MS,
      }),
    [client, gf, id],
  );
}

/**
 * Statistics for a filter, aggregated in the core. The filtered numbers are never
 * derived from the unfiltered ones - the module recomputes them, which is what
 * keeps them identical to desktop's.
 */
export function useStatistics(input: StatsFilterInput): UseQueryResult<StatsSummary> {
  const filter = toStatsFilter(input);
  return useQuery({
    queryKey: queryKeys.statistics(filter),
    queryFn: () => getStatistics(filter),
    enabled: useLogLoaded(),
    staleTime: statsStaleTime(filter),
  });
}

/** When the recent period of a filter starts, by the core's calendar. Undefined without one. */
export function usePeriodStart(input: StatsFilterInput): number | undefined {
  const filter = toStatsFilter(input);
  return useQuery({
    queryKey: queryKeys.statistics(filter),
    queryFn: () => getStatistics(filter),
    enabled: useLogLoaded() && Boolean(filter?.recentMonths),
    staleTime: statsStaleTime(filter),
    select: ({ periodStartWhen }) => periodStartWhen || undefined,
  }).data;
}
