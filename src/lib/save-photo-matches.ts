// AI-generated (Claude)
// Linking the photos of a reviewed match, all or none.

import type { QueryClient } from '@tanstack/react-query';

import { updateDives } from '../../modules/ssrf-core/src';
import type { Dive } from '@/models';
import type { PhotoGroup } from '@/models/photo-matches';
import { commitLogbook, type Commit } from './logbook-write';

export function savePhotoMatches(
  client: QueryClient,
  groups: readonly PhotoGroup[],
): Promise<Commit<Dive[]>> {
  return commitLogbook(
    client,
    () =>
      updateDives(
        groups.map(({ id, add }) => ({ id, patch: { media: { add } } })),
        { exclusive: true, historyKind: 'linkDiveMedia' },
      ),
    { save: 'now' },
  );
}
