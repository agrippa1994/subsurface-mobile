// AI-generated (Claude)
// What a core makes of a logbook, as a few hashes. tests/core/fixtures/native-parity.json has
// those of the core this one was ported from, at the last commit that had it.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { AsyncCore } from '../../modules/ssrf-core/src/api';
import { tempDir } from './fixtures';

export type Digest = {
  dives: number;
  saved: string;
  details: string;
  profiles: string;
  statistics: string;
};

const sha = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16);

/**
 * Ids count up by process, and the last digits of a float depend on the compiler: clang joins
 * a multiplication and an addition on arm64, which JavaScript cannot. Six digits are more than
 * any screen shows; a value that sits on the edge between two roundings is moved off it.
 */
function plain(value: unknown, key = ''): unknown {
  if (/^(id|tripId)$/.test(key)) return undefined;
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value : Number((value * (1 + 1e-10)).toPrecision(6));
  }
  if (Array.isArray(value)) return value.map((item) => plain(item));
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1));
    return Object.fromEntries(entries.map(([name, item]) => [name, plain(item, name)]));
  }
  return value;
}

/** Null for a file the core refuses. */
export async function digest(
  core: Pick<AsyncCore, 'loadFromXML' | 'saveToXML' | 'listDives' | 'getDive' | 'getProfile' | 'getStatistics'>,
  path: string,
): Promise<Digest | null> {
  try {
    await core.loadFromXML(path);
  } catch {
    return null;
  }
  const dives = await core.listDives();
  const details: unknown[] = [];
  const profiles: unknown[] = [];
  for (const { id } of dives) {
    const dive = await core.getDive(id);
    details.push(dive);
    for (let dc = 0; dc < dive.dcs.length; dc += 1) {
      profiles.push(await core.getProfile(id, dc, { gfLow: 40, gfHigh: 85 }));
    }
  }
  const saved = join(tempDir(), 'saved.ssrf');
  await core.saveToXML(saved);
  return {
    dives: dives.length,
    saved: sha(readFileSync(saved, 'utf8')),
    details: sha(JSON.stringify(plain(details))),
    profiles: sha(JSON.stringify(plain(profiles))),
    statistics: sha(JSON.stringify(plain(await core.getStatistics()))),
  };
}
