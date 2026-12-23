// AI-generated (Claude)
// SSI `get_divelog` response -> Subsurface SSRF XML.
//
// The inverse of converter.ts, with one structural difference: this file does not
// build dives in memory. It writes the XML document the core's own parser reads,
// so the core stays the only thing that decides what a dive is, and the same text
// serves as the downloadable .ssrf file and as the input to `importFile`.
//
// Everything here reads the raw JSON (`decode: raw => raw`) rather than the
// library's decoded model, because that decoder drops any value whose wire type
// differs from its declaration, and SSI sends numbers, numeric strings and 0/1
// flags interchangeably. Dropping a dive's depth over that would be silent loss.
//
// What the field guide leaves unspecified was settled against two real SSI records
// compared with the same dives downloaded from the computer into SSRF:
//   - `d` is positive metres, `te` Celsius, `t` milliseconds, `ndl` minutes (99 is
//     the computer's own ceiling and appears in the desktop download too).
//   - `alarmDataset[].position` is a 0-based index into the samples: NODECO_2MIN at
//     position 88 is 7:25, where the desktop download shows the limit reach 2 minutes.
//   - `odin_user_log_si_before` is seconds, as converter.ts already sends it.
//   - Time fields in `de` (deco stop) have no real record to check against. They
//     are read as seconds, which is libdivecomputer's unit for them.
//
// SSRF has no slot for the per-sample gradient factors (`gn`, `gs`): the core
// derives those curves from the tissue model when it draws the profile. The
// configured GF and the end-of-dive GF are kept as extra data, under the "GF Low"
// and "GF High" keys the core's own importers use.

import {
  asObject,
  celsius,
  flag,
  fromImperial,
  list,
  num,
  positive,
  str,
  type Json,
} from './raw-fields';
import { fnv1a32, hex32 } from '../fnv1a';
import { MANUAL_DC_MODEL } from '../dive-basics';
import { amount, element, fixed, minutes, tag, wrap } from './ssrf-xml';
import { eventsXml, readEvents } from './ssrf-events';
import { sampleSummary, readSamples, samplesXml } from './ssrf-samples';
import {
  resolveSite,
  siteXml,
  type CatalogueSite,
  type ExistingSite,
  type SiteDraft,
} from './ssrf-sites';
import { readTanks, tankOfReadings, tanksXml } from './ssrf-tanks';
import { SSI_TAG } from './tag';
import { DiveIndex } from './dive-index';
import { t } from '@/i18n';
export { isSameDive } from './dive-index';

/** Labels for SSI's numeric codes, by `logbook_vars` table name. All optional. */
export type SsiLogbookLabels = {
  tables: ReadonlyMap<string, ReadonlyMap<number, string>>;
  wildlife: ReadonlyMap<number, string>;
  gear: ReadonlyMap<number, string>;
};

export const NO_SSI_LABELS: SsiLogbookLabels = {
  tables: new Map(),
  wildlife: new Map(),
  gear: new Map(),
};

/** The part of an existing dive needed to recognize it. */
export type ExistingDive = {
  when: number;
  durationSec: number;
  maxDepthMm: number;
  meanDepthMm: number;
};

export type SsiToSsrfInput = {
  /** The raw `get_divelog` body. */
  divelog: unknown;
  labels?: SsiLogbookLabels;
  /** Leave empty to convert every dive, for a standalone file. */
  existingDives?: readonly ExistingDive[];
  existingSites?: readonly ExistingSite[];
  catalogue?: readonly CatalogueSite[];
  /** Keys from `previewSsiLogbook`. Leave out to convert every dive. */
  only?: ReadonlySet<string>;
};

/** One SSI dive, for a screen to offer. `when` is in the core's convention. */
export type SsiDivePreview = ExistingDive & {
  key: string;
  number: number | null;
  siteName: string;
  buddy: string;
  /** A dive in `existingDives` matches this one, so importing it would add nothing. */
  inLog: boolean;
};

export type SsiToSsrfResult = {
  xml: string;
  /** Dives written to the XML. */
  dives: number;
  /** SSI dives that match a dive already in the log, and were left out. */
  alreadyPresent: number;
  /** SSI's own duplicates of a dive in the same response. */
  duplicates: number;
  /** Records with no usable date. */
  unreadable: number;
  sites: number;
};

// --- Dive time -------------------------------------------------------------

/**
 * The dive's start as the wall-clock reading SSI stores, as Unix seconds in the
 * core's convention: that reading treated as UTC. See localParts in converter.ts.
 */
function readWhen(raw: Json): { date: string; time: string; when: number } | null {
  const datetime = /^(\d{4}-\d{2}-\d{2})[ T+](\d{2}):(\d{2})(?::(\d{2}))?/.exec(
    str(raw.odin_user_log_datetime),
  );
  const date = datetime?.[1] ?? str(raw.odin_user_log_date);
  const clock = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(str(raw.odin_user_log_entry_time));
  const hours = datetime?.[2] ?? clock?.[1] ?? '00';
  const mins = datetime?.[3] ?? clock?.[2] ?? '00';
  const secs = datetime?.[4] ?? clock?.[3] ?? '00';
  const time = `${hours.padStart(2, '0')}:${mins}:${secs}`;

  const when = Date.parse(`${date}T${time}Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(when)) {
    return null;
  }
  return { date, time, when: when / 1000 };
}

// --- People and labels -----------------------------------------------------

function labelOf(labels: SsiLogbookLabels, table: string, code: unknown): string {
  const id = positive(code);
  return id === null ? '' : (labels.tables.get(table)?.get(id) ?? '');
}

function buddyName(raw: Json): string {
  const first = str(raw.firstname) || str(raw.forename);
  return [first, str(raw.lastname)].filter((part) => part !== '').join(' ') || str(raw.nickname);
}

/**
 * Every buddy by every id a dive may refer to them by. Deleted ones stay: removing
 * someone from the list does not change who was on a past dive. See buddies.ts for
 * why `id` and `buddy_master_id` are both candidates, with `id` winning a clash.
 */
function buddyNames(raw: readonly Json[]): Map<number, string> {
  const names = new Map<number, string>();
  for (const key of ['buddy_master_id', 'id']) {
    for (const buddy of raw) {
      const id = positive(buddy[key]);
      const name = buddyName(buddy);
      if (id !== null && name !== '') {
        names.set(id, name);
      }
    }
  }
  return names;
}

/** "Casey Brandt #130971" is a name and an SSI number; only the name is a person. */
function withoutLeaderNumber(name: string): string {
  return name.replace(/\s*#\d+\s*$/, '');
}

function readBuddies(raw: Json, names: ReadonlyMap<number, string>): string {
  const people = list(raw.odin_user_log_buddy_ids)
    .map((id) => names.get(num(id) ?? -1) ?? '')
    .concat(withoutLeaderNumber(str(raw.odin_user_log_buddy_confirmed_name)))
    .filter((name) => name !== '');
  return [...new Set(people)].join(', ');
}

function readTags(raw: Json, labels: SsiLogbookLabels): string[] {
  const specials = str(raw.odin_user_log_var_specialdive_id)
    .split(/[,;\s]+/)
    .map((id) => labelOf(labels, 'specialdive', id));
  const tags = [SSI_TAG, labelOf(labels, 'entry', raw.odin_user_log_var_entry_id), ...specials]
    .map((tag) => tag.toLocaleLowerCase())
    .filter((tag) => tag !== '');
  return [...new Set(tags)];
}

/** What SSI records and SSRF has no field for, kept readable under the diver's own notes. */
function readNotes(raw: Json, labels: SsiLogbookLabels, hasSamples: boolean): string {
  const visibility = fromImperial(raw.odin_user_log_vis_m, raw.odin_user_log_vis_ft, 0.3048);
  const namesFrom = (ids: unknown, table: ReadonlyMap<number, string>): string =>
    list(ids)
      .map((id) => table.get(num(id) ?? -1) ?? '')
      .filter((name) => name !== '')
      .join(', ');
  const maxWater = celsius(raw.odin_user_log_watertemp_max_c, raw.odin_user_log_watertemp_max_f);

  const alarms = [
    flag(raw.odin_user_log_alarm_fast_ascent) ? 'fast ascent' : '',
    flag(raw.odin_user_log_alarm_deco_stop) ? 'deco stop' : '',
    flag(raw.odin_user_log_alarm_deco_violation) ? 'deco violation' : '',
  ]
    .filter((alarm) => alarm !== '')
    .join(', ');

  const details: [string, string][] = [
    ['Dive type', labelOf(labels, 'divetype', raw.odin_user_log_var_divetype_id)],
    ['Water body', labelOf(labels, 'water_body', raw.odin_user_log_var_water_body_id)],
    ['Weather', labelOf(labels, 'weather', raw.odin_user_log_var_weather_id)],
    ['Current', labelOf(labels, 'current', raw.odin_user_log_var_current_id)],
    ['Surface', labelOf(labels, 'surface', raw.odin_user_log_var_surface_id)],
    ['Visibility', visibility === null ? '' : `${fixed(visibility, 1)} m`],
    // The samples carry this when there are any; the core reads the maximum from them.
    ['Max water temperature', hasSamples || maxWater === null ? '' : `${fixed(maxWater, 1)} C`],
    ['Dive center', str(raw.odin_user_log_divecenter_confirmed_name)],
    ['Wildlife', namesFrom(raw.odin_user_log_animal_ids, labels.wildlife)],
    ['Gear', namesFrom(raw.odin_user_log_gear, labels.gear)],
    // With an alarm dataset these are events on the profile instead.
    ['Alarms', list(raw.odin_user_log_alarmDataset).length > 0 ? '' : alarms],
  ];
  const lines = details
    .filter(([, value]) => value !== '')
    .map(([label, value]) => `${label}: ${value}`);

  return [str(raw.odin_user_log_comment), lines.join('\n')]
    .filter((part) => part !== '')
    .join('\n\n');
}

function readExtraData(raw: Json): [string, string][] {
  const out: [string, string][] = [];
  const add = (key: string, value: unknown) => {
    const text = str(value);
    if (text !== '' && text !== '0') {
      out.push([key, text]);
    }
  };

  add('Serial', raw.odin_user_log_divecomputer_serial_nr);
  add('FW Version', raw.odin_user_log_divecomputer_firmware);
  add('Deco model', raw.log_extended_data_decomodel);

  // "85 / 85", or the two separate fields a newer record may use instead.
  const combined = /(\d+)\s*\/\s*(\d+)/.exec(str(raw.odin_user_log_gf_set));
  add('GF Low', combined?.[1] ?? raw.odin_user_log_gf_set_1);
  add('GF High', combined?.[2] ?? raw.odin_user_log_gf_set_2);
  add('GF at end', raw.odin_user_log_gf_end);
  add('CNS at start', raw.odin_user_log_cns_start);
  add('OTU at start', raw.odin_user_log_otu_start);
  // The dive attributes hold these too, but the core recalculates both from the
  // profile, so SSI's own figures survive only here.
  add('CNS at end', raw.odin_user_log_cns_end);
  add('OTU at end', raw.odin_user_log_otu_end);
  add('Deco time', raw.odin_user_log_deco_time);

  add('SSI log id', raw.odin_user_log_id);
  add('SSI dive number', raw.odin_user_log_nr);
  add('SSI dive reference', raw.odin_user_log_divecomputer_dive_ref);
  return out;
}

// --- Dives -----------------------------------------------------------------

/** What SSI records about the rig, in terms of the core's dive modes. */
function readDiveMode(raw: Json): string {
  if (positive(raw.odin_user_log_ccr_unit_id) !== null) {
    return 'CCR';
  }
  if (positive(raw.odin_user_log_scr_unit_id) !== null) {
    return 'PSCR';
  }
  return str(raw.odin_user_log_frddisc) !== '' ||
    positive(raw.odin_user_log_frd_weight_kg) !== null
    ? 'Freedive'
    : '';
}

type Converted = {
  key: string;
  number: number | null;
  buddy: string;
  identity: ExistingDive;
  serialize(): string;
  site: SiteDraft | null;
  hasSamples: boolean;
};

type Start = { date: string; time: string; duration: string };

/** A whole number, or nothing. */
function rounded(value: number | null, unit = ''): string | null {
  return value === null ? null : `${Math.round(value)}${unit}`;
}

function diveXml(
  raw: Json,
  dive: {
    number: number | null;
    site: SiteDraft | null;
    buddy: string;
    labels: SsiLogbookLabels;
    start: Start;
    hasSamples: boolean;
    /** The cylinders, and the dive computer. */
    content: string;
    computer: string;
  },
): string {
  const { labels } = dive;
  const rating = positive(raw.odin_user_log_rating);
  const sac = positive(raw.odin_user_log_amv_l);
  const weight = fromImperial(raw.odin_user_log_weight_kg, raw.odin_user_log_weight_lb, 0.453592);
  return wrap(
    'dive',
    {
      number: rounded(dive.number),
      rating: rating !== null && rating <= 5 ? rounded(rating) : null,
      sac: sac === null ? null : `${sac.toFixed(3)} l/min`,
      otu: rounded(positive(raw.odin_user_log_otu_end)),
      cns: rounded(positive(raw.odin_user_log_cns_end), '%'),
      divesiteid: dive.site && hex32(dive.site.uuid),
      tags: readTags(raw, labels).join(', '),
      ...dive.start,
    },
    element('divemaster', withoutLeaderNumber(str(raw.odin_user_log_leader_confirmed_name))) +
      element('buddy', dive.buddy) +
      element('notes', readNotes(raw, labels, dive.hasSamples)) +
      element('suit', labelOf(labels, 'suit', raw.odin_user_log_frd_suit)) +
      dive.content +
      (weight === null ? '' : tag('weightsystem', { weight: amount(weight, 3, ' kg') })) +
      dive.computer,
  );
}

function computerXml(
  raw: Json,
  dive: {
    identity: string;
    start: Start;
    maxDepth: number;
    meanDepth: number | null;
    /** The events and samples. */
    profile: string;
  },
): string {
  const name = str(raw.odin_user_log_divecomputer_name) || str(raw.odin_user_log_diveComputer);
  const manufacturer = str(raw.odin_user_log_divecomputer_manufacturer);
  const model = [manufacturer, name].filter((part) => part !== '').join(' ');
  const serial = str(raw.odin_user_log_divecomputer_serial_nr);
  // Stable ids for the core's 32-bit identifiers, where zero means "unset".
  const id = (text: string) => (model === '' ? null : hex32(fnv1a32(text) || 1));

  const max = amount(dive.maxDepth > 0 ? dive.maxDepth : null, 3, ' m');
  const mean = amount(dive.meanDepth, 3, ' m');
  const air = celsius(raw.odin_user_log_airtemp_c, raw.odin_user_log_airtemp_f);
  const water = celsius(raw.odin_user_log_watertemp_c, raw.odin_user_log_watertemp_f);
  const surfaceInterval = positive(raw.odin_user_log_si_before);
  // Fresh and salt are the only two water types SSI has, and the only ones it needs.
  const salinity = { 4: '1000 g/l', 5: '1030 g/l' }[
    positive(raw.odin_user_log_var_watertype_id) ?? 0
  ];
  return wrap(
    'divecomputer',
    {
      model: model || MANUAL_DC_MODEL,
      deviceid: id(`ssi-${model}-${serial}`),
      diveid: id(`ssi-dive-${dive.identity}`),
      dctype: readDiveMode(raw),
      ...dive.start,
    },
    (max || mean ? tag('depth', { max, mean }) : '') +
      (air !== null || water !== null
        ? tag('temperature', { air: amount(air, 2, ' C'), water: amount(water, 2, ' C') })
        : '') +
      (surfaceInterval === null ? '' : element('surfacetime', minutes(surfaceInterval))) +
      (salinity ? tag('water', { salinity }) : '') +
      readExtraData(raw)
        .map(([key, value]) => tag('extradata', { key, value }))
        .join('') +
      dive.profile,
  );
}

function convertDive(
  raw: Json,
  context: {
    labels: SsiLogbookLabels;
    buddies: ReadonlyMap<number, string>;
    ssiSites: ReadonlyMap<number, Json>;
    catalogue: ReadonlyMap<number, CatalogueSite>;
    existingSites: readonly ExistingSite[];
  },
): Converted | null {
  const when = readWhen(raw);
  if (when === null) {
    return null;
  }

  const { labels } = context;
  const { sampleEnd, sampleDepth, hasSamples } = sampleSummary(raw);
  const site = resolveSite(raw, context.ssiSites, context.catalogue, context.existingSites);

  const durationSec = sampleEnd || Math.round((positive(raw.odin_user_log_divetime) ?? 0) * 60);
  const maxDepth =
    fromImperial(raw.odin_user_log_depth_m, raw.odin_user_log_depth_ft, 0.3048) ?? sampleDepth;
  const meanDepth = fromImperial(
    raw.odin_user_log_avg_depth_m,
    raw.odin_user_log_avg_depth_ft,
    0.3048,
  );

  const number = positive(raw.odin_user_log_nr);
  const identity = str(raw.odin_user_log_id) || `${when.date} ${when.time}`;
  const buddy = readBuddies(raw, context.buddies);
  const serialize = () => {
    const samples = readSamples(raw);
    const tanks = readTanks(raw, labelOf(labels, 'tanktype', raw.odin_user_log_var_tanktype_id));
    // The core has nowhere to keep a pressure reading without a cylinder to put it on,
    // and SSI logs them independently. The readings themselves describe this one.
    const readings = samples.flatMap((sample) => sample.pressureBar[0] ?? []);
    if (tanks.length === 0 && readings.length > 0) {
      tanks.push(tankOfReadings(readings));
    }
    const start = { date: when.date, time: when.time, duration: minutes(durationSec) };
    const computer = computerXml(raw, {
      identity,
      start,
      maxDepth,
      meanDepth,
      profile: eventsXml(readEvents(raw, samples, tanks.length)) + samplesXml(samples),
    });
    return diveXml(raw, {
      number,
      site,
      buddy,
      labels,
      start,
      hasSamples: samples.length > 0,
      content: tanksXml(tanks),
      computer,
    });
  };

  return {
    key: identity,
    number,
    buddy,
    identity: {
      when: when.when,
      durationSec,
      maxDepthMm: Math.round(maxDepth * 1000),
      meanDepthMm: Math.round((meanDepth ?? 0) * 1000),
    },
    serialize,
    site,
    hasSamples,
  };
}

function byId(raw: readonly Json[], key: string): Map<number, Json> {
  const map = new Map<number, Json>();
  for (const entry of raw) {
    const id = positive(entry[key]);
    if (id !== null) {
      map.set(id, entry);
    }
  }
  return map;
}

/** Every readable SSI dive, sorted out into the new and the already present. */
function collectDives({
  divelog,
  labels = NO_SSI_LABELS,
  existingDives = [],
  existingSites = [],
  catalogue = [],
}: SsiToSsrfInput) {
  const body = asObject(divelog);
  const records = list(body.logbook_details).map(asObject);
  const context = {
    labels,
    buddies: buddyNames(list(body.logbook_buddies).map(asObject)),
    ssiSites: byId(list(body.logbook_sites).map(asObject), 'odin_dive_sites_id'),
    catalogue: new Map(catalogue.map((site) => [site.id, site])),
    existingSites,
  };

  const existingIndex = new DiveIndex(existingDives);
  const presentIndex = new DiveIndex();
  const keptIndex = new DiveIndex();
  const kept: Converted[] = [];
  const present: Converted[] = [];
  let duplicates = 0;
  let unreadable = 0;

  for (const raw of records) {
    if (flag(raw.odin_user_log_deleted)) {
      continue;
    }
    const converted = convertDive(raw, context);
    if (converted === null) {
      unreadable++;
      continue;
    }
    if (existingIndex.find(converted.identity) >= 0) {
      // SSI's own duplicates count once here too, so a list of these adds up.
      if (presentIndex.find(converted.identity) >= 0) {
        duplicates++;
      } else {
        presentIndex.put(converted.identity);
        present.push(converted);
      }
      continue;
    }

    const twin = keptIndex.find(converted.identity);
    if (twin >= 0) {
      duplicates++;
      // The copy with a profile is the one worth having.
      if (!kept[twin].hasSamples && converted.hasSamples) {
        keptIndex.put(converted.identity, twin);
        kept[twin] = converted;
      }
      continue;
    }
    keptIndex.put(converted.identity);
    kept.push(converted);
  }

  return { kept, present, duplicates, unreadable };
}

/**
 * The SSRF document for an SSI logbook. Deleted dives are left out, and so is any
 * dive that matches one in `existingDives`, which is what makes a second import of
 * the same logbook add nothing. With `only`, the counts describe the chosen dives.
 */
export function convertSsiLogbookToSsrf(input: SsiToSsrfInput): SsiToSsrfResult {
  const { only } = input;
  const collected = collectDives(input);
  const chosen = (dive: Converted) => only === undefined || only.has(dive.key);

  const kept = collected.kept.filter(chosen).sort((a, b) => a.identity.when - b.identity.when);

  const sites = new Map<number, SiteDraft>();
  for (const { site } of kept) {
    if (site !== null) {
      sites.set(site.uuid, site);
    }
  }

  const xml =
    "<divelog program='subsurface' version='3'>\n" +
    '<divesites>\n' +
    [...sites.values()].map(siteXml).join('') +
    '</divesites>\n' +
    '<dives>\n' +
    kept.map((dive) => dive.serialize()).join('') +
    '</dives>\n' +
    '</divelog>\n';

  return {
    xml,
    dives: kept.length,
    alreadyPresent: collected.present.filter(chosen).length,
    duplicates: only === undefined ? collected.duplicates : 0,
    unreadable: only === undefined ? collected.unreadable : 0,
    sites: sites.size,
  };
}

/** The SSI dives as a list to choose from, newest first. */
export function previewSsiLogbook(input: SsiToSsrfInput): SsiDivePreview[] {
  const { kept, present } = collectDives(input);
  const preview = (dive: Converted, inLog: boolean): SsiDivePreview => ({
    ...dive.identity,
    key: dive.key,
    number: dive.number,
    siteName: dive.site?.name ?? '',
    buddy: dive.buddy,
    inLog,
  });
  return [...kept.map((dive) => preview(dive, false)), ...present.map((dive) => preview(dive, true))]
    .sort((a, b) => b.when - a.when);
}

/** Dives that exist in the log and not in SSI: what replacing the log would lose. */
export function countDivesOnlyInLog(
  existing: readonly ExistingDive[],
  ssi: readonly ExistingDive[],
): number {
  const index = new DiveIndex(ssi);
  return existing.filter(dive => index.find(dive) < 0).length;
}

/** The result in a sentence, for the screen that ran the import. */
export function describeSsiImport(result: SsiToSsrfResult): string {
  const parts = [t('ssiImport.result.added', { count: result.dives })];
  if (result.alreadyPresent > 0) {
    parts.push(t('ssiImport.result.present', { count: result.alreadyPresent }));
  }
  if (result.duplicates > 0) {
    parts.push(t('ssiImport.result.duplicates', { count: result.duplicates }));
  }
  if (result.unreadable > 0) {
    parts.push(t('ssiImport.result.unreadable', { count: result.unreadable }));
  }
  return parts.join(' ');
}
