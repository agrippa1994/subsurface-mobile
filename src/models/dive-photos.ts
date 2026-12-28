// AI-generated (Claude)
import { instantOf } from './wall-clock';

export type PhotoAsset = {
  local: string;
  cloud?: string;
  time?: number;
  video: boolean;
  duration: number;
};

export function photoURI(asset: Pick<PhotoAsset, 'cloud' | 'local'>): string {
  const id = encodeURIComponent(asset.cloud || asset.local).replace(
    /[!'()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
  );
  return `ssrf-photos://v1/${asset.cloud ? 'cloud' : 'local'}/${id}`;
}

export function parsePhotoURI(uri: string) {
  const match = /^ssrf-photos:\/\/v1\/(cloud|local)\/([\w.%~-]+)$/.exec(uri);
  if (!match) return null;
  try {
    const id = decodeURIComponent(match[2]);
    return id.includes('\0') ? null : { id, cloud: match[1] === 'cloud' };
  } catch {
    return null;
  }
}

/** The start of the dive on the camera's clock, in seconds. */
export function captureStart(when: number, zoneSec: number | null, correction: number) {
  return instantOf(when, zoneSec) / 1000 - correction;
}

/** A correction or an offset as typed: whole seconds that the core's 32 bits hold, or null. */
export function parseSeconds(text: string): number | null {
  const seconds = Number(text);
  return /^[+-]?\d+$/.test(text.trim()) && Math.abs(seconds) <= 2147483647 ? seconds : null;
}

// Retain the exact source URI, including any noncanonical percent escapes.
// Only PhotoKit results for requested local IDs may replace links.
export async function photoPromotions(
  filenames: string[],
  library: {
    access(request: boolean): Promise<string>;
    lookup(ids: string[]): Promise<PhotoAsset[]>;
  },
  current: () => boolean,
): Promise<Record<string, string>> {
  const sources = new Map<string, string[]>();
  for (const filename of filenames) {
    const ref = parsePhotoURI(filename);
    if (!ref || ref.cloud) continue;
    sources.set(ref.id, [...(sources.get(ref.id) ?? []), filename]);
  }
  if (!sources.size) return {};
  const access = await library.access(false);
  if (access !== 'limited' && access !== 'full') return {};

  const links: Record<string, string> = {};
  const ids = [...sources.keys()];
  for (let i = 0; i < ids.length; i += 200) {
    if (!current()) return {};
    for (const asset of await library.lookup(ids.slice(i, i + 200))) {
      if (!asset.cloud) continue;
      for (const source of sources.get(asset.local) ?? []) links[source] = photoURI(asset);
    }
  }
  return current() ? links : {};
}
