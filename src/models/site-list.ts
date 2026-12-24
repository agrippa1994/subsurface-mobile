// AI-generated (Claude)
// The dive sites as a list: how a row reads, their order, and the search.

import { formatCoordinates } from './coordinates';
import type { DiveSite } from './index';
import { t } from '@/i18n';

export type SiteRow = {
  uuid: number;
  title: string;
  subtitle: string;
  countText: string;
  hasGps: boolean;
};

export function toSiteRow(site: DiveSite): SiteRow {
  return {
    uuid: site.uuid,
    title: site.name.trim() === '' ? t('sites.unnamed') : site.name,
    subtitle: site.hasGps ? formatCoordinates(site.latUdeg, site.lonUdeg) : t('sites.noPosition'),
    countText: t('common.diveCount', { count: site.diveCount }),
    hasGps: site.hasGps,
  };
}

export function sortSitesByName(sites: readonly DiveSite[]): DiveSite[] {
  return [...sites].sort((a, b) => a.name.localeCompare(b.name) || a.uuid - b.uuid);
}

/** The sites whose name holds the query; all of them for an empty one. */
export function searchSites(sites: readonly DiveSite[], query: string): readonly DiveSite[] {
  const wanted = query.trim().toLowerCase();
  return wanted === '' ? sites : sites.filter((site) => site.name.toLowerCase().includes(wanted));
}
