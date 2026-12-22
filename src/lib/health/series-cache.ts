// AI-generated (Claude)
// The fingerprints of the series the sync has already worked out.
//
// A sync compares every dive, and the dear part is the profile each one's samples are
// taken from. The module can say cheaply what a profile's series come from, so a dive
// whose hash is known needs none. Keyed by that content, not by dive: an entry cannot be
// about the wrong dive after a reload, and it outlives the launch.
//
// A cache file: losing it costs one slow sync. It names the build that wrote it, since a
// new one may thin or plot the samples differently.

import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';

import type { SeriesFingerprint } from '@/models/health-sync';
import { HEALTH_FORMAT_VERSION } from '@/models/health-sync';

type Entries = Record<string, SeriesFingerprint>;

const file = () => new File(Paths.cache, 'health-series.json');
const build = () =>
  [
    HEALTH_FORMAT_VERSION,
    Constants.expoConfig?.version,
    Constants.expoConfig?.extra?.core?.commit,
  ].join('/');

let entries: Entries | null = null;

export function knownSeries(): Readonly<Entries> {
  if (entries === null) {
    try {
      const stored = JSON.parse(file().textSync()) as { build?: string; entries?: Entries };
      entries = (stored.build === build() && stored.entries) || {};
    } catch {
      entries = {}; // None yet, or not readable: it is worked out again.
    }
  }
  return entries;
}

/** Keeps `next` in place of all that was known, so what is no longer in the log goes. */
export function rememberSeries(next: Entries): void {
  entries = next;
  try {
    const target = file();
    if (!target.exists) target.create();
    target.write(JSON.stringify({ build: build(), entries: next }));
  } catch {
    // Still good for this launch.
  }
}
