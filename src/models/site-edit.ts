// AI-generated (Claude)
// Presentation model of the dive-site editor.
//
// Pure functions only - no React, no native module.

import { changedFields } from './changed-fields';
import { distanceMeters } from './coordinates';
import type { DiveSite, DiveSiteInput } from './index';
import { udegToDegrees } from './units';
import { t } from '@/i18n';

export type SiteDraft = {
  /** 0 for a site that does not exist yet. */
  uuid: number;
  name: string;
  description: string;
  notes: string;
  /** Null when the site has no position. */
  latUdeg: number | null;
  lonUdeg: number | null;
};

export const EMPTY_SITE_DRAFT: SiteDraft = {
  uuid: 0,
  name: '',
  description: '',
  notes: '',
  latUdeg: null,
  lonUdeg: null,
};

export function siteDraftFrom(site: DiveSite): SiteDraft {
  return {
    uuid: site.uuid,
    name: site.name,
    description: site.description,
    notes: site.notes,
    latUdeg: site.hasGps ? site.latUdeg : null,
    lonUdeg: site.hasGps ? site.lonUdeg : null,
  };
}

// --- Validation and patch building -----------------------------------------

export type SiteValidation = { ok: true } | { ok: false; message: string };

/**
 * A site must have a name: `divelog.sites.create()` accepts an empty one, but
 * the dive list and the site picker have nothing to show for it, and desktop
 * Subsurface treats an unnamed site as a site to be merged away.
 */
export function validateSiteDraft(draft: SiteDraft): SiteValidation {
  if (draft.name.trim() === '') {
    return { ok: false, message: t('sites.validation.name') };
  }
  if ((draft.latUdeg === null) !== (draft.lonUdeg === null)) {
    return { ok: false, message: t('sites.validation.position') };
  }
  return { ok: true };
}

/** The draft as a save writes it. No position is 0/0 to the core (`location_t::is_zero`). */
function saved({ name, description, notes, latUdeg, lonUdeg }: SiteDraft) {
  return {
    name: name.trim(),
    description: description.trim(),
    notes: notes.trim(),
    latUdeg: latUdeg ?? 0,
    lonUdeg: lonUdeg ?? 0,
  };
}

/**
 * The `upsertDiveSite` argument for `draft`. Only the fields that differ from
 * `original` are sent, because the binding overwrites exactly what the argument
 * mentions (sites.cpp `upsert_dive_site`). A new site sends everything it has.
 */
export function buildSiteInput(draft: SiteDraft, original?: DiveSite): DiveSiteInput {
  const next = saved(draft);
  const input: DiveSiteInput = original
    ? changedFields(saved(siteDraftFrom(original)), next)
    : next;
  // Half a position is none: the binding takes the half that is missing for 0.
  if (input.latUdeg !== undefined || input.lonUdeg !== undefined) {
    input.latUdeg = next.latUdeg;
    input.lonUdeg = next.lonUdeg;
  }
  return draft.uuid === 0 ? input : { ...input, uuid: draft.uuid };
}

/** True when the upsert would change nothing, so the write can be skipped. */
export function isEmptySiteInput(input: DiveSiteInput): boolean {
  return Object.keys(input).filter((key) => key !== 'uuid').length === 0;
}

// --- Duplicates ------------------------------------------------------------

/** Sites sharing a name with `draft`, excluding the site being edited. */
export function findDuplicateSites(
  draft: SiteDraft,
  sites: readonly DiveSite[]
): DiveSite[] {
  const name = draft.name.trim().toLocaleLowerCase();
  if (name === '') {
    return [];
  }
  return sites.filter(
    (site) => site.uuid !== draft.uuid && site.name.trim().toLocaleLowerCase() === name
  );
}

/**
 * Sites within `radiusMeters` of the draft's position, nearest first. Used to
 * warn before creating a second site on top of an existing one - the same
 * problem `dive_site::merge` exists to clean up after.
 */
export function findNearbySites(
  draft: SiteDraft,
  sites: readonly DiveSite[],
  radiusMeters = 100
): DiveSite[] {
  if (draft.latUdeg === null || draft.lonUdeg === null) {
    return [];
  }
  const here = { lat: udegToDegrees(draft.latUdeg), lon: udegToDegrees(draft.lonUdeg) };

  return sites
    .filter((site) => site.uuid !== draft.uuid && site.hasGps)
    .map((site) => ({
      site,
      distance: distanceMeters(here, {
        lat: udegToDegrees(site.latUdeg),
        lon: udegToDegrees(site.lonUdeg),
      }),
    }))
    .filter((entry) => entry.distance <= radiusMeters)
    .sort((a, b) => a.distance - b.distance)
    .map((entry) => entry.site);
}
