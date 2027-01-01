// AI-generated (Claude)
// Port of bindings/suunto-xml.cpp: the samples of a Suunto DM4 XML export, which are in three
// base64 blobs. The stylesheet copies them into an element that no parser of the core reads,
// so such a dive comes without a profile, and dive::fixup_dive() makes one up from its depth
// and duration. The layout is the one the DM4 database has (import-suunto.ts): float32 metres,
// uint8 degrees and int32 mbar, one of each every SampleInterval seconds.

import { fixupDiveSelf } from '../dive';
import type { Dive, DiveLog } from '../model';
import { lrint } from '../numeric';
import type { Steps } from '../steps';
import { atoi } from '../strtod';
import { cToMkelvin } from '../units';
import { parseXml } from '../xml/reader';
import { base64Decode } from './base64';

const SUUNTO_NAMESPACE = 'schemas.datacontract.org/2004/07/Suunto.Diving.Dal';
const FIELDS = ['sampleinterval', 'profileblob', 'temperatureblob', 'pressureblob'];

const withoutPrefix = (name: string): string => name.slice(name.indexOf(':') + 1).toLowerCase();

/** The text of `FIELDS`, by name. Null if the document is no dive of Suunto's. */
function* readFields(xml: string): Steps<Map<string, string> | null> {
  const fields = new Map<string, string>();
  let isSuunto = false;
  let depth = 0;
  // The child of the root that is being read, if it is one of them.
  let field = '';
  const { errors } = yield* parseXml(xml, {
    open(name, attributes) {
      depth += 1;
      if (depth === 1) {
        const declares = (value: string, i: number): boolean =>
          i % 2 === 1 && attributes[i - 1].startsWith('xmlns') && value.includes(SUUNTO_NAMESPACE);
        isSuunto = withoutPrefix(name) === 'dive' && attributes.some(declares);
      } else if (depth === 2) {
        const child = withoutPrefix(name);
        // Of two, the first.
        field = FIELDS.includes(child) && !fields.has(child) ? child : '';
        if (field) fields.set(field, '');
      }
    },
    text(value) {
      if (field) fields.set(field, fields.get(field)! + value);
    },
    close() {
      depth -= 1;
      if (depth === 1) field = '';
    },
  });
  return isSuunto && errors.length === 0 ? fields : null;
}

const viewOf = (bytes: Uint8Array): DataView =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/**
 * If `xml` is a dive of a DM4 export, gives every dive of `log` from `firstNew` on the profile
 * in it. Does nothing for any other document. Returns how many dives got one.
 */
export function* decodeSuuntoDm4Profile(
  xml: string,
  log: DiveLog,
  firstNew: number,
): Steps<number> {
  if (!xml.includes(SUUNTO_NAMESPACE)) return 0;
  const fields = yield* readFields(xml);
  if (!fields) return 0;
  const interval = atoi(fields.get('sampleinterval') ?? '');
  if (interval <= 0) return 0;
  const [depths, temperatures, pressures] = FIELDS.slice(1).map((name) =>
    viewOf(base64Decode(fields.get(name) ?? '')),
  );
  if (depths.byteLength === 0) return 0;

  const dives = log.dives.slice(firstNew);
  for (const dive of dives) setProfile(dive, interval, depths, temperatures, pressures);
  return dives.length;
}

function setProfile(
  dive: Dive,
  interval: number,
  depths: DataView,
  temperatures: DataView,
  pressures: DataView,
): void {
  const dc = dive.dcs[0];
  const { samples } = dc;
  // What is there was made up, see above.
  samples.clear();
  const duration = dive.duration || dc.duration;
  for (let i = 0; i * interval < duration && (i + 1) * 4 <= depths.byteLength; i += 1) {
    const at = samples.append();
    samples.time.set(at, i * interval);
    samples.depth.set(at, lrint(Math.fround(depths.getFloat32(i * 4, true) * 1000.0)));
    if (i < temperatures.byteLength) {
      samples.temperature.set(at, cToMkelvin(temperatures.getUint8(i)));
    }
    if ((i + 1) * 4 <= pressures.byteLength) {
      samples.addPressure(at, 0, pressures.getInt32(i * 4, true));
    }
  }
  samples.trim();
  // Mean depth and duration came from what was made up too.
  fixupDiveSelf(dive);
}
