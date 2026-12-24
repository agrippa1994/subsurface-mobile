// AI-generated (Claude)
// Where an SSI dive was, as a site of the logbook: one that is there already if there is one.

import { distanceMeters } from '../coordinates';
import { fnv1a32, hex32 } from '../fnv1a';
import { num, positive, str, type Json } from './raw-fields';
import { element, tag, wrap } from './ssrf-xml';

const NEARBY_SITE_METERS = 100;
const SAME_NAME_SITE_METERS = 5000;

/** The part of an existing site needed to reuse it instead of adding a copy. */
export type ExistingSite = {
  uuid: number;
  name: string;
  latUdeg: number;
  lonUdeg: number;
  hasGps: boolean;
  description: string;
  notes: string;
};

/** A catalogue entry, for a dive whose site `logbook_sites` does not include. */
export type CatalogueSite = { id: number; name: string; lat: number; lon: number; country: string };

export type SiteDraft = {
  uuid: number;
  name: string;
  lat: number | null;
  lon: number | null;
  description: string;
  notes: string;
  country: string;
  region: string;
};

function validPosition(lat: number | null, lon: number | null): boolean {
  return (
    lat !== null &&
    lon !== null &&
    (lat !== 0 || lon !== 0) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
  );
}

/** The site already in the log that this one is, by position or by name and place. */
function matchExistingSite(
  name: string,
  lat: number | null,
  lon: number | null,
  existing: readonly ExistingSite[],
): ExistingSite | undefined {
  const wanted = name.toLocaleLowerCase();
  const located = validPosition(lat, lon);

  return existing.find((site) => {
    const sameName = site.name.trim().toLocaleLowerCase() === wanted && wanted !== '';
    if (!site.hasGps || !located) {
      return sameName;
    }
    const distance = distanceMeters(
      lat as number,
      lon as number,
      site.latUdeg / 1e6,
      site.lonUdeg / 1e6,
    );
    return distance <= NEARBY_SITE_METERS || (sameName && distance <= SAME_NAME_SITE_METERS);
  });
}

/** Stable, for the same site to be the same on every import. Zero means "unset" to the core. */
function siteId(text: string): number {
  return fnv1a32(text) || 1;
}

/**
 * The site for one SSI id. An existing site is written with its exact fields, which
 * is what the core's `get_same` compares on import: the dive then lands on that site
 * and no copy is added.
 */
export function resolveSite(
  raw: Json,
  ssiSites: ReadonlyMap<number, Json>,
  catalogue: ReadonlyMap<number, CatalogueSite>,
  existing: readonly ExistingSite[],
): SiteDraft | null {
  const id = positive(raw.odin_user_log_dive_sites_id);
  const site = id === null ? undefined : ssiSites.get(id);
  const entry = id === null ? undefined : catalogue.get(id);

  let lat = num(site?.odin_dive_sites_lat) ?? entry?.lat ?? null;
  let lon = num(site?.odin_dive_sites_lon) ?? entry?.lon ?? null;
  if (!validPosition(lat, lon)) {
    lat = num(raw.odin_user_log_pos_start_latitude);
    lon = num(raw.odin_user_log_pos_start_longitude);
  }
  const located = validPosition(lat, lon);

  const named = str(site?.odin_dive_sites_name) || (entry?.name ?? '');
  if (named === '' && id === null && !located) {
    return null;
  }
  const name =
    named !== '' ? named : id !== null ? `SSI site ${id}` : `SSI position ${lat}, ${lon}`;

  const match = matchExistingSite(name, lat, lon, existing);
  if (match) {
    return {
      uuid: match.uuid,
      name: match.name,
      lat: match.hasGps ? match.latUdeg / 1e6 : null,
      lon: match.hasGps ? match.lonUdeg / 1e6 : null,
      description: match.description,
      notes: match.notes,
      country: '',
      region: '',
    };
  }

  return {
    uuid: siteId(id !== null ? `ssi-site-${id}` : `ssi-position-${lat},${lon}`),
    name,
    lat: located ? lat : null,
    lon: located ? lon : null,
    description: '',
    notes: '',
    country: str(site?.odin_dive_sites_meta_country) || (entry?.country ?? ''),
    region: str(site?.odin_dive_sites_regions_name) || str(site?.odin_dive_sites_meta_region),
  };
}

export function siteXml(site: SiteDraft): string {
  const { lat, lon } = site;
  // TC_COUNTRY and TC_ADMIN_L1 in core/taxonomy.h; origin 0 is "entered by hand".
  const place = (cat: string, value: string) =>
    value === '' ? '' : tag('geo', { cat, origin: '0', value });
  return wrap(
    'site',
    {
      uuid: hex32(site.uuid),
      name: site.name,
      gps: lat !== null && lon !== null ? `${lat.toFixed(6)} ${lon.toFixed(6)}` : null,
      description: site.description,
    },
    element('notes', site.notes) + place('2', site.country) + place('3', site.region),
  );
}
