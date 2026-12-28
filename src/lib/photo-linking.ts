// AI-generated (Claude)
// Finding the photos taken during the logbook's dives, linking the reviewed ones, and
// keeping the links good on the diver's other devices.

import type { QueryClient } from '@tanstack/react-query';

import {
  getDive,
  getHistoryState,
  listDives,
  localPhotoLinks,
  promotePhotoLinks,
  updateDives,
} from '../../modules/ssrf-core/src';
import type { Dive } from '@/models';
import { photoPromotions } from '@/models/dive-photos';
import { matchLogbook, type PhotoGroup, type PhotoMatch } from '@/models/photo-matches';
import { t } from '@/i18n';
import type { LogbookStamp } from '@/models/logbook-stamp';
import type { Photos } from './dive-photos';
import { unchangedSince } from './logbook-persist';
import { commitLogbook } from './logbook-write';

/** Matches the photo library with every dive. `correction`: the camera's clock, in seconds. */
export function findPhotoMatches(
  library: Photos,
  correction: number,
  active: () => boolean,
  progress: (done: number, total: number) => void,
): Promise<PhotoMatch[]> {
  return matchLogbook(
    listDives(),
    correction,
    {
      read: getDive,
      resolveCloudIDs: library.resolveCloudIDs?.bind(library),
      matches: (a, b) => library.matches(a, b),
      resolve: (id, cloud) => library.resolve(id, cloud),
    },
    active,
    progress,
  );
}

/** A match the diver reviewed, and the logbook it was made in. */
export type ReviewedPhotos = { stamp: LogbookStamp; groups: readonly PhotoGroup[] };

/** Links the photos of a reviewed match, all or none, in the logbook they were matched with. */
export function linkPhotos(
  client: QueryClient,
  { stamp, groups }: ReviewedPhotos,
): Promise<Dive[]> {
  return commitLogbook(client, () => {
    if (!unchangedSince(stamp)) throw new Error(t('dive.media.changed'));
    return updateDives(
      groups.map(({ id, add }) => ({ id, patch: { media: { add } } })),
      { exclusive: true, historyKind: 'linkDiveMedia' },
    );
  });
}

/**
 * Turns the links to photos on this device into links to the same photos in iCloud, for
 * those that are there by now. `active` stops it, once the logbook is no longer the one
 * it started with.
 */
export async function promotePhotos(
  client: QueryClient,
  library: Photos,
  active: () => boolean,
): Promise<void> {
  // An automatic history entry would discard a pending redo.
  const current = () => active() && getHistoryState().redoDepth === 0;
  if (!current()) return;
  const links = await photoPromotions(localPhotoLinks(), library, current);
  if (!Object.keys(links).length) return;
  await commitLogbook(client, () => (current() ? promotePhotoLinks(links) : 0), {
    changed: (promoted) => promoted > 0,
  });
}
