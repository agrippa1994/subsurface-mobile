// AI-generated (Claude)
// Port of core/divesite.cpp: one dive site. The table of them is in divesitetable.ts.

import { reportInfo } from './errors';
import { type Dive, DiveSite } from './model';
import { hasLocation, type Location } from './units';

/** `dive_site(name, location)`. Not in any table yet, see registerSite(). */
export function makeDiveSite(name = '', location: Location = { lat: 0, lon: 0 }): DiveSite {
  const site = new DiveSite();
  site.name = name;
  site.location = { lat: location.lat, lon: location.lon };
  return site;
}

export const divesiteCompUuid = (a: DiveSite, b: DiveSite): number => a.uuid - b.uuid;

export const nrOfDives = (site: DiveSite): number => site.dives.length;

export const isSelected = (site: DiveSite): boolean => site.dives.some((d) => d.selected);

export const hasGpsLocation = (site: DiveSite): boolean => hasLocation(site.location);

/** Without any of these a dive site is pointless. */
export const isEmpty = (site: DiveSite): boolean =>
  site.name === '' && site.description === '' && site.notes === '' && !hasLocation(site.location);

function mergeString(a: string, b: string): string {
  if (b === '' || a === b) return a;
  return a === '' ? b : `(${a}) or (${b})`;
}

/** Takes from `b` what `site` does not have, and puts texts side by side. */
export function mergeSite(site: DiveSite, b: DiveSite): void {
  if (!hasLocation(site.location)) site.location = b.location;
  site.name = mergeString(site.name, b.name);
  site.notes = mergeString(site.notes, b.notes);
  site.description = mergeString(site.description, b.description);
  if (site.taxonomy.length === 0) site.taxonomy = b.taxonomy;
}

export function addDiveToSite(site: DiveSite, dive: Dive): void {
  if (dive.diveSite === site) return;
  if (dive.diveSite) {
    reportInfo('Warning: adding dive that already belongs to a dive site to a different site');
    unregisterDiveFromDiveSite(dive);
  }
  site.dives.push(dive);
  dive.diveSite = site;
}

/** The site the dive was at, if any. */
export function unregisterDiveFromDiveSite(dive: Dive): DiveSite | null {
  const site = dive.diveSite;
  if (!site) return null;
  const index = site.dives.indexOf(dive);
  if (index >= 0) site.dives.splice(index, 1);
  else reportInfo('Warning: dive not found in its dive site');
  dive.diveSite = null;
  return site;
}
