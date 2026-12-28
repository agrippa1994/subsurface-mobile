// AI-generated (Claude)
// The filter every screen of the Statistics stack answers to (statistics-context.tsx), what
// it can be set to, and the ways to set it. It narrows inside the core: every screen asks
// for its numbers again with the filter in force, and derives none from the others.
import { useMemo } from 'react';

import { diveYears, NO_FILTER, withRecentPeriod, withYear, type RecentPeriod } from '@/models/statistics';
import { useDives, useSites } from '@/queries/logbook';

import { useStatisticsContext } from './statistics-context';

export function useStatsFilter() {
  const { filter, setFilter } = useStatisticsContext();
  const { data: dives = [] } = useDives();
  const { data: sites = [] } = useSites();

  /** Years the log covers, newest first. */
  const years = useMemo(() => diveYears(dives), [dives]);
  /** Sites with at least one dive, most-dived first. */
  const divedSites = useMemo(
    () => sites.filter((site) => site.diveCount > 0).sort((a, b) => b.diveCount - a.diveCount),
    [sites],
  );

  return {
    filter,
    years,
    sites: divedSites,
    /** Planned dives in the log. They count, as on desktop, unless left out. */
    plannedDives: dives.filter((dive) => dive.planned).length,
    setYear: (year: number | null) => setFilter((current) => withYear(current, year)),
    /** The legacy summary's periods; clears the year, as a year clears it. */
    setRecentPeriod: (months: RecentPeriod | null) =>
      setFilter((current) => withRecentPeriod(current, months)),
    setSite: (siteUuid: number | null) => setFilter((current) => ({ ...current, siteUuid })),
    setExcludePlanned: (excludePlanned: boolean) =>
      setFilter((current) => ({ ...current, excludePlanned })),
    clear: () => setFilter(() => NO_FILTER),
  };
}
