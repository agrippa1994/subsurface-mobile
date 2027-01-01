// AI-generated (Claude)
// Port of core/divesitetable.h, whose code is in core/divesite.cpp: a log's dive sites,
// sorted by uuid.

import { divesiteCompUuid, isEmpty, makeDiveSite } from './divesite';
import { type DiveSite, type Dive } from './model';
import { lowerBound } from './numeric';
import { sha1Uint32 } from './sha1';
import { getDistance, hasLocation, type Location, sameLocation } from './units';

/** Adds in its place, which it returns. */
export function putSite(sites: DiveSite[], site: DiveSite): number {
  const index = lowerBound(sites, (other) => divesiteCompUuid(other, site));
  sites.splice(index, 0, site);
  return index;
}

/** Takes the site out. Returns the index it had, -1 if it was not there. */
export function pullSite(sites: DiveSite[], site: DiveSite): number {
  const index = sites.indexOf(site);
  if (index >= 0) sites.splice(index, 1);
  return index;
}

export function getByUuid(sites: DiveSite[], uuid: number): DiveSite | null {
  const site = sites[lowerBound(sites, (other) => other.uuid - uuid)];
  return site !== undefined && site.uuid === uuid ? site : null;
}

// Several sites can have the same name or place. These return the first.

export const getByName = (sites: DiveSite[], name: string): DiveSite | null =>
  sites.find((site) => site.name === name) ?? null;

export const getByGpsAndName = (
  sites: DiveSite[],
  name: string,
  location: Location,
): DiveSite | null =>
  sites.find((site) => site.name === name && sameLocation(site.location, location)) ?? null;

/** The closest one less than `distance` metres away. */
export function getByGpsProximity(
  sites: DiveSite[],
  location: Location,
  distance: number,
): DiveSite | null {
  let found: DiveSite | null = null;
  let closest = distance;
  for (const site of sites) {
    if (!hasLocation(site.location)) continue;
    const current = getDistance(site.location, location);
    if (current < closest) {
      closest = current;
      found = site;
    }
  }
  return found;
}

/** The one that is equal in all but the taxonomy, which an import does not fill in. */
export const getSameSite = (sites: DiveSite[], site: DiveSite): DiveSite | null =>
  sites.find(
    (other) =>
      other.name === site.name &&
      sameLocation(other.location, site.location) &&
      other.description === site.description &&
      other.notes === site.notes,
  ) ?? null;

/** Adds the site, with a uuid of its own: made from its texts, so that it can be foreseen. */
export function registerSite(sites: DiveSite[], site: DiveSite): number {
  if (!site.uuid) site.uuid = sha1Uint32(site.name + site.description + site.notes);
  // A reimport can bring a site of the same uuid that has gone its own way.
  while (site.uuid === 0 || getByUuid(sites, site.uuid)) site.uuid = (site.uuid + 1) >>> 0;
  return putSite(sites, site);
}

/** In a file, sites go by their uuid. */
export function allocOrGet(sites: DiveSite[], uuid: number): DiveSite {
  const known = uuid ? getByUuid(sites, uuid) : null;
  if (known) return known;
  const site = makeDiveSite();
  site.uuid = uuid;
  registerSite(sites, site);
  return site;
}

/** `dive_site_table::create()` */
export function createSite(sites: DiveSite[], name: string, location?: Location): DiveSite {
  const site = makeDiveSite(name, location);
  registerSite(sites, site);
  return site;
}

/** Takes the dives off the empty sites. The sites stay, for the writer to leave out. */
export function purgeEmpty(sites: DiveSite[]): void {
  for (const site of sites) {
    if (!isEmpty(site)) continue;
    const dives: Dive[] = site.dives;
    site.dives = [];
    for (const dive of dives) {
      if (dive.diveSite === site) dive.diveSite = null;
    }
  }
}
