// AI-generated (Claude)
// The inventory, its configurations and the packing lists, kept beside the logbook.
//
// The files are src/lib/logbook-file.ts's, which checks that nothing changed since the
// book was read. Both writes take that book, so a form saves against what it opened with.

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { File } from 'expo-file-system';
import { useMemo } from 'react';

import {
  equipmentBook,
  saveEquipment,
  savePacking,
  type EquipmentBook,
} from '@/lib/equipment-book';
import { queryKeys } from '@/lib/query-keys';
import type { DiveSummary } from '@/models';
import { indexGear } from '@/models/gear';
import type { Packing } from '@/models/packing';
import { useLogLoaded } from '@/queries/logbook';

export function useGear(enabled = true): UseQueryResult<EquipmentBook> {
  return useQuery({
    queryKey: queryKeys.equipment(),
    queryFn: equipmentBook,
    enabled: useLogLoaded() && enabled,
  });
}

/** Which dives each item was on. */
export function useGearIndex(dives: readonly DiveSummary[] | undefined) {
  return useMemo(() => indexGear(dives ?? []), [dives]);
}

/** `added` maps the attachment paths new in `items` to the picked files. */
export type EquipmentChange = Pick<EquipmentBook, 'items' | 'configurations'> & {
  base: EquipmentBook;
  added?: Record<string, File>;
};

/** Writes the inventory. A path no item names any more takes its file with it. */
export function useSaveEquipment(): UseMutationResult<void, Error, EquipmentChange> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ base, added, ...next }: EquipmentChange) => saveEquipment(base, next, added),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.equipment() }),
  });
}

/** Writes the packing lists, all of them. Answers with the book as it is then. */
export function useSavePacking(): UseMutationResult<
  EquipmentBook,
  Error,
  { base: EquipmentBook; packing: Packing[] }
> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ base, packing }) => savePacking(base, packing),
    onSuccess: (book) => client.setQueryData(queryKeys.equipment(), book),
  });
}

/** Has the screens read the files again, dropping what they show of a write that failed. */
export function useRereadGear(): () => void {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: queryKeys.equipment() });
}
