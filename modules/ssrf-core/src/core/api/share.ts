// AI-generated (Claude)
// Port of bindings/share.cpp: one dive handed from diver to diver, written to a file of its
// own and read out of it into another logbook.
//
// The file is an ordinary SSRF logbook of one dive and its site, so desktop Subsurface opens
// it. An attribute on the root, which the parser ignores, tells the app that it is a dive
// someone shared rather than a logbook.

import type { Dive as DiveJson, SharedDive } from '../../SsrfCore.types';
import { cloneDive, endtime } from '../dive';
import { pullDive, registerDive, updateCylinderRelatedInfo } from '../divelist';
import { addDiveToSite, hasGpsLocation, isEmpty, unregisterDiveFromDiveSite } from '../divesite';
import { getByUuid, getSameSite, registerSite } from '../divesitetable';
import { fail } from '../errors';
import { DiveLog, state, type Dive, type DiveSite } from '../model';
import { saveOneDive, saveOneDiveSite } from '../save-xml';
import { runSteps } from '../steps';
import { unregisterDiveFromTrip } from '../trip';
import { getDistance } from '../units';
import { decodeXml } from '../xml/reader';
import { getSite, has, readSource, requireDive, requireString, writeFile, type Args } from './args';
import { applyDivePatch, requirePatch } from './dive-edit';
import type { EditStep } from './edit-step';
import { parseXml } from './logbook-io';
import { diveSummaryToJson, diveToJson } from './marshal';
import { foldText } from './text-fold';

const MARKER = "shared='dive'";

/** Two sites of one name this close are one site, whatever else was noted about them. */
const SAME_SITE_METERS = 1000;

/**
 * `ssi` says the dive is in the sender's SSI logbook (src/models/ssi/tag.ts), and `gear:<uuid>`
 * names an item of the sender's inventory (src/models/gear.ts). Any other tag is the diver's.
 */
const SENDERS_OWN = /^(?:ssi|gear:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i;

/**
 * Takes off the dive what only means something in the logbook it comes from. On the way out,
 * so that it does not leave the phone, and on the way in, whoever wrote the file.
 */
function strip(d: Dive): void {
  d.number = 0;
  d.notrip = false;
  d.pictures = [];
  d.tags = d.tags.filter((tag) => !SENDERS_OWN.test(tag));
}

function isSharedDive(text: string): boolean {
  const root = text.indexOf('<divelog');
  return root >= 0 && root <= 1024 && text.slice(root, text.indexOf('>', root)).includes(MARKER);
}

function readText(args: Args): { text: string; name: string } {
  const { bytes, name } = readSource(args);
  return { text: decodeXml(bytes), name };
}

type Shared = {
  log: DiveLog;
  dive: Dive;
  /** The site in this logbook that the dive's is, if there is one. */
  knownSite: DiveSite | null;
};

function findKnownSite(site: DiveSite): DiveSite | null {
  const same = getSameSite(state.log.sites, site);
  if (same || !site.name) return same;
  const name = foldText(site.name);
  return (
    state.log.sites.find(
      (known) =>
        foldText(known.name) === name &&
        (!hasGpsLocation(known) ||
          !hasGpsLocation(site) ||
          getDistance(known.location, site.location) <= SAME_SITE_METERS),
    ) ?? null
  );
}

/**
 * Comes out the same each time for one file and one logbook, so that a patch made against the
 * reply of readSharedDive can be applied by addSharedDive.
 */
function parseSharedDive(text: string, name: string): Shared {
  const log = new DiveLog();
  if (!runSteps(parseXml(name, text, log))) fail('failed to parse ' + name);
  if (log.dives.length !== 1) fail('not one dive in ' + name);

  const [dive] = log.dives;
  unregisterDiveFromTrip(dive);
  strip(dive);
  dive.number = state.log.dives.reduce((last, { number }) => Math.max(last, number), 0) + 1;

  const site = dive.diveSite;
  const knownSite = site && findKnownSite(site);
  if (site && !knownSite) {
    // A uuid is often made from the name alone, so another site can have it. Told apart here,
    // as registerSite() would, so that it never names the wrong one.
    while (site.uuid === 0 || getByUuid(state.log.sites, site.uuid)) {
      site.uuid = (site.uuid + 1) >>> 0;
    }
  }
  updateCylinderRelatedInfo(state.log.dives, dive);
  return { log, dive, knownSite };
}

function sharedDiveToJson({ dive, knownSite }: Shared): DiveJson {
  const json = diveToJson(dive);
  return knownSite ? { ...json, siteUuid: knownSite.uuid, siteName: knownSite.name } : json;
}

const overlap = (a: Dive, b: Dive): boolean =>
  a.when === b.when || (a.when < endtime(b) && b.when < endtime(a));

export function exportSharedDive(args: Args): { path: string } {
  const copy = cloneDive(requireDive(args));
  const path = requireString(args, 'path');
  strip(copy);
  // A logbook does not keep a site that says nothing either.
  if (copy.diveSite && isEmpty(copy.diveSite)) copy.diveSite = null;

  // Without the settings of a whole logbook, which hold the fingerprints of the sender's dive
  // computers.
  writeFile(
    path,
    `<divelog program='subsurface' version='3' ${MARKER}>\n<divesites>\n` +
      (copy.diveSite ? saveOneDiveSite(copy.diveSite) : '') +
      `</divesites>\n<dives>\n${saveOneDive(copy)}</dives>\n</divelog>\n`,
  );
  return { path };
}

/** Null for a file that is not a shared dive. */
export function readSharedDive(args: Args): SharedDive | null {
  const { text, name } = readText(args);
  if (!isSharedDive(text)) return null;
  const shared = parseSharedDive(text, name);
  return {
    dive: sharedDiveToJson(shared),
    overlaps: state.log.dives.filter((d) => overlap(d, shared.dive)).map(diveSummaryToJson),
  };
}

/** The dive as addSharedDive would add it. `siteUuid` is ignored. */
export function previewSharedDive(args: Args): DiveJson {
  const { text, name } = readText(args);
  const shared = parseSharedDive(text, name);
  applyDivePatch(shared.dive, requirePatch(args));
  updateCylinderRelatedInfo(state.log.dives, shared.dive);
  return sharedDiveToJson(shared);
}

/**
 * The site the dive goes to in this logbook. `own` is the one it came with, if any, and is
 * moved into the logbook if it is new here.
 */
function settleSite(
  knownSite: DiveSite | null,
  own: DiveSite | null,
  patch: Args,
): DiveSite | null {
  if (has(patch, 'siteUuid')) return getSite(patch, 'siteUuid');
  if (knownSite) return knownSite;
  if (!own || isEmpty(own)) return null;
  own.dives = [];
  registerSite(state.log.sites, own);
  return own;
}

/** Never merged into a dive that is there, unlike an import: the diver was asked. */
export function addSharedDive(args: Args, step: EditStep): DiveJson {
  step.changesNoDive();
  const { text, name } = readText(args);
  const patch = requirePatch(args);
  const { log, dive, knownSite } = parseSharedDive(text, name);
  applyDivePatch(dive, patch);

  // The last that can be refused, and before anything else is in the logbook.
  const site = settleSite(knownSite, unregisterDiveFromDiveSite(dive), patch);
  pullDive(log.dives, dive);
  registerDive(state.log.dives, dive);
  if (site) addDiveToSite(site, dive);
  return diveToJson(dive);
}
