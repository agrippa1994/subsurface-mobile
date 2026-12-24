// AI-generated (Claude)
import { wasDived } from './dive-list';
import type { Dive, DivePicture, DiveSummary } from './index';
import { zoneOf } from './wall-clock';
import { captureStart, parsePhotoURI, photoURI, type PhotoAsset } from './dive-photos';

type Window = { dive: DiveSummary; start: number; end: number };
export type PhotoMatch = {
  asset: PhotoAsset;
  options: { dive: DiveSummary; offsetSec: number }[];
  selected?: number;
};

type Source = {
  read(id: number): Pick<Dive, 'pictures'> & { dcs: { timezoneOffset: number }[] };
  matches(start: number, end: number): Promise<PhotoAsset[]>;
  resolveCloudIDs?(ids: string[]): Promise<string[]>;
  resolve(id: string, cloud: boolean): Promise<PhotoAsset | null>;
};

// Only query times covered by actual dives. Coalesce overlapping intervals
// so a capture shared by two computers is presented once, with both choices.
export async function matchLogbook(
  dives: DiveSummary[],
  correction: number,
  source: Source,
  current: () => boolean,
  progress: (done: number, total: number) => void,
): Promise<PhotoMatch[]> {
  const linked = new Set<string>();
  const clouds = new Set<string>();
  const windows: Window[] = [];
  let tick = Date.now();
  for (const dive of dives) {
    if (Date.now() - tick >= 6) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      tick = Date.now();
    }
    if (!current()) return [];
    const detail = source.read(dive.id);
    for (const pic of detail.pictures ?? []) {
      const ref = parsePhotoURI(pic.filename);
      if (ref) (ref.cloud ? clouds : linked).add(ref.id);
    }
    if (!wasDived(dive) || dive.durationSec <= 0) continue;
    const start = captureStart(dive.when, zoneOf(detail.dcs[0]), correction);
    windows.push({ dive, start, end: start + dive.durationSec });
  }
  windows.sort((a, b) => a.start - b.start);
  const results: PhotoMatch[] = [];
  const seen = new Set<string>();
  let i = 0;
  while (i < windows.length) {
    if (!current()) return [];
    const first = i;
    const start = windows[i].start;
    let end = windows[i++].end;
    while (i < windows.length && windows[i].start <= end) {
      end = Math.max(end, windows[i++].end);
    }
    const group = windows.slice(first, i);
    const assets = await source.matches(start, end);
    if (!current()) return [];
    for (const asset of assets) {
      const time = asset.time;
      if (time == null || linked.has(asset.local) || (asset.cloud && clouds.has(asset.cloud)))
        continue;
      const key = photoURI(asset);
      if (seen.has(key)) continue;
      const options = group
        .filter((w) => time >= w.start && time <= w.end)
        .map((w) => ({ dive: w.dive, offsetSec: Math.round(time - w.start) }));
      if (!options.length) continue;
      seen.add(key);
      results.push({
        asset,
        options,
        selected: options.length === 1 ? options[0].dive.id : undefined,
      });
    }
    progress(i, windows.length);
  }

  // A previously linked cloud asset may currently only have a local ID.
  const pending = new Set(results.filter(m => !m.asset.cloud).map(m => m.asset.local));
  const ids = [...clouds];
  const size = source.resolveCloudIDs ? 200 : 1;
  for (let i = 0; i < ids.length && pending.size; i += size) {
    if (!current()) return [];
    const locals = source.resolveCloudIDs
      ? await source.resolveCloudIDs(ids.slice(i, i + size))
      : [(await source.resolve(ids[i], true))?.local];
    if (!current()) return [];
    for (const local of locals) {
      if (local && pending.delete(local)) linked.add(local);
    }
  }
  return results.filter((m) => !linked.has(m.asset.local)).reverse();
}

/** What one dive gains. */
export type PhotoGroup = { id: number; add: DivePicture[] };

export function selectedGroups(matches: PhotoMatch[]): PhotoGroup[] {
  const groups = new Map<number, DivePicture[]>();
  for (const { asset, options, selected } of matches) {
    const option = options.find((o) => o.dive.id === selected);
    if (!option) continue;
    const id = option.dive.id;
    const add = groups.get(id) ?? [];
    add.push({ filename: photoURI(asset), offsetSec: option.offsetSec });
    groups.set(id, add);
  }
  return Array.from(groups, ([id, add]) => ({ id, add }));
}
