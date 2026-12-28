// AI-generated (Claude)
// Where an SSI dive was, as a site of the logbook: one that is there already if there is one.

import { distanceMeters, isPosition, type Position } from '../coordinates';
import { fnv1a32, hex32 } from '../fnv1a';
import { decodeEntities } from '../html-entities';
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

function positionOf(lat: number | null, lon: number | null): Position | null {
  return lat !== null && lon !== null && isPosition({ lat, lon }) ? { lat, lon } : null;
}

/** The site already in the log that this one is, by position or by name and place. */
function matchExistingSite(
  name: string,
  at: Position | null,
  existing: readonly ExistingSite[],
): ExistingSite | undefined {
  const wanted = name.toLocaleLowerCase();

  return existing.find((site) => {
    const sameName = site.name.trim().toLocaleLowerCase() === wanted && wanted !== '';
    if (!site.hasGps || at === null) {
      return sameName;
    }
    const distance = distanceMeters(at, { lat: site.latUdeg / 1e6, lon: site.lonUdeg / 1e6 });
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

  const at =
    positionOf(
      num(site?.odin_dive_sites_lat) ?? entry?.lat ?? null,
      num(site?.odin_dive_sites_lon) ?? entry?.lon ?? null,
    ) ??
    positionOf(
      num(raw.odin_user_log_pos_start_latitude),
      num(raw.odin_user_log_pos_start_longitude),
    );

  // Without an id there is neither an entry nor a name, only where the dive was.
  const known = id !== null ? `ssi-site-${id}` : at && `ssi-position-${at.lat},${at.lon}`;
  if (known === null) {
    return null;
  }
  const name =
    decodeEntities(str(site?.odin_dive_sites_name)) ||
    entry?.name ||
    (id !== null ? `SSI site ${id}` : `SSI position ${at?.lat}, ${at?.lon}`);

  const match = matchExistingSite(name, at, existing);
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
    uuid: siteId(known),
    name,
    lat: at?.lat ?? null,
    lon: at?.lon ?? null,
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
