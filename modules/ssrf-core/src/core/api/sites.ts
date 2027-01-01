// AI-generated (Claude)
// Port of bindings/sites.cpp: the dive sites of the logbook.

import type { DiveSite as DiveSiteJson } from '../../SsrfCore.types';
import { unregisterDiveFromDiveSite } from '../divesite';
import { createSite, pullSite } from '../divesitetable';
import { state } from '../model';
import { getInt, getSite, getString, has, requireSite, type Args } from './args';
import type { EditStep } from './edit-step';
import { diveSiteToJson } from './marshal';

export const listDiveSites = (): DiveSiteJson[] => state.log.sites.map(diveSiteToJson);

/** Overwrites only what the caller sent, in the site it names or in a new one. */
export function upsertDiveSite(args: Args, step: EditStep): { uuid: number } {
  step.changesNoDive();
  const location = { lat: getInt(args, 'latUdeg', 0), lon: getInt(args, 'lonUdeg', 0) };

  const known = getSite(args, 'uuid');
  step.facts.isNew = !known;
  const site = known ?? createSite(state.log.sites, getString(args, 'name'), location);

  if (has(args, 'name')) site.name = getString(args, 'name');
  if (has(args, 'description')) site.description = getString(args, 'description');
  if (has(args, 'notes')) site.notes = getString(args, 'notes');
  step.facts.siteName = site.name;
  if (has(args, 'latUdeg') || has(args, 'lonUdeg')) site.location = location;

  return { uuid: site.uuid };
}

export function deleteDiveSite(args: Args, step: EditStep): { sites: number } {
  step.changesNoDive();
  const site = requireSite(args, 'uuid');
  step.facts.siteName = site.name;
  step.facts.siteDives = site.dives.length;

  for (const dive of [...site.dives]) {
    step.changes(dive);
    unregisterDiveFromDiveSite(dive);
  }
  pullSite(state.log.sites, site);
  return { sites: state.log.sites.length };
}
