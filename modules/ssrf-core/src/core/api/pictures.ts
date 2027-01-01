// AI-generated (Claude)
// Port of bindings/pictures.cpp: the photos and videos linked to dives.

import { fail } from '../errors';
import { state, type Dive, type Picture } from '../model';
import { addPicture, comparePictures, getPictureIdx } from '../picture';
import { asString, has, isObject, type Args, INT_MAX } from './args';
import type { EditStep } from './edit-step';

const LOCAL = 'ssrf-photos://v1/local/';
/**
 * As parsePhotoURI() in src/models/dive-photos.ts. Links that the gallery cannot decode stay in
 * the file as they are, but none is made or changed here.
 */
const LINK = /^ssrf-photos:\/\/v1\/(cloud|local)\/((?:%[\da-fA-F]{2}|[\w.~-])+)$/;

function isValidPhoto(uri: string, kind?: 'cloud' | 'local'): boolean {
  const match = LINK.exec(uri);
  if (!match || (kind && match[1] !== kind)) return false;
  try {
    return !decodeURIComponent(match[2]).includes('\0');
  } catch {
    return false;
  }
}

/**
 * The core keeps the pictures of one dive only. All of them are kept here, desktop paths and
 * unknown links included, at the time they were taken.
 */
export function mergePictures(merged: Dive, dives: readonly Dive[]): void {
  merged.pictures = [];
  for (const source of dives) {
    for (const picture of source.pictures) {
      if (getPictureIdx(merged.pictures, picture.filename) >= 0) continue;
      const offset = source.when - merged.when + picture.offset;
      if (Math.abs(offset) > INT_MAX) fail('Picture offset out of range');
      addPicture(merged.pictures, { ...picture, offset });
    }
  }
}

export function localPhotoLinks(): string[] {
  const links = new Set<string>();
  for (const { pictures } of state.log.dives) {
    for (const { filename } of pictures) if (filename.startsWith(LOCAL)) links.add(filename);
  }
  return [...links].sort();
}

/** Returns how many links changed. */
export function promotePhotoLinks(args: Args, step: EditStep): number {
  step.changesNoDive();
  const { links } = args;
  if (!isObject(links)) fail('Expected Photos mappings');
  const promoted = new Map<string, string>();
  for (const [from, to] of Object.entries(links)) {
    const name = asString(to);
    if (!isValidPhoto(from, 'local') || !isValidPhoto(name, 'cloud')) {
      fail('Invalid Photos mapping');
    }
    promoted.set(from, name);
  }

  // The answer of the photo library comes later. Only links that are still there change, and
  // keep their offset and place even if the dive was edited.
  let changed = 0;
  for (const dive of state.log.dives) {
    if (!dive.pictures.some(({ filename }) => promoted.has(filename))) continue;
    const pictures: Picture[] = dive.pictures.map((picture) => ({ ...picture }));
    let reorder = false;
    for (const picture of pictures) {
      const name = promoted.get(picture.filename);
      // Two timings for one photo cannot be combined.
      if (name === undefined || getPictureIdx(pictures, name) >= 0) continue;
      picture.filename = name;
      reorder = true;
      changed += 1;
    }
    if (!reorder) continue;
    step.changes(dive);
    dive.pictures = pictures.sort(comparePictures);
  }
  return changed;
}

/** The pictures of the dive with one removed and others added. */
export function patchedPictures(dive: Dive, media: unknown): Picture[] {
  const pictures = [...dive.pictures];
  if (!isObject(media)) fail('Expected Photos links');
  let removed: Picture | undefined;
  if (has(media, 'remove')) {
    const name = asString(media.remove);
    const index = getPictureIdx(pictures, name);
    if (!isValidPhoto(name) || index < 0) fail('Unknown Photos link');
    [removed] = pictures.splice(index, 1);
  }
  if (!Array.isArray(media.add)) fail('Expected Photos links');
  for (const item of media.add as Args[]) {
    const filename = asString(item?.filename);
    const offset = item.offsetSec;
    if (typeof offset !== 'number' || !Number.isInteger(offset)) fail('Expected whole seconds');
    if (
      !isValidPhoto(filename) ||
      Math.abs(offset) > INT_MAX ||
      getPictureIdx(pictures, filename) >= 0
    ) {
      fail('Invalid or duplicate Photos link');
    }
    const location = removed?.filename === filename ? removed.location : { lat: 0, lon: 0 };
    addPicture(pictures, { filename, offset, location });
  }
  return pictures;
}
