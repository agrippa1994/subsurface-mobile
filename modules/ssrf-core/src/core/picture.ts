// AI-generated (Claude)
// Port of core/picture.cpp, without reading the time and place out of image files: the app
// does that itself.

import type { Picture } from './model';
import { compareStrings, lowerBound } from './numeric';

/** By offset, then by name. */
export const comparePictures = (a: Picture, b: Picture): number =>
  a.offset - b.offset || compareStrings(a.filename, b.filename);

/** Adds in its place. */
export function addPicture(pictures: Picture[], picture: Picture): void {
  const index = lowerBound(pictures, (other) => comparePictures(other, picture));
  pictures.splice(index, 0, picture);
}

/** -1 if there is none of that name. */
export const getPictureIdx = (pictures: Picture[], filename: string): number =>
  pictures.findIndex((picture) => picture.filename === filename);
