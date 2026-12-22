// AI-generated (Claude)
import { QueryObserver, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';

import { createQueryClient } from './query-client';
import { queryKeys } from './query-keys';

const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

/** What a screen does with a query: reads it while open. */
async function open(client: QueryClient, queryKey: QueryKey, queryFn: () => unknown) {
  const observer = new QueryObserver(client, { queryKey, queryFn });
  const close = observer.subscribe(() => {});
  await settled();
  return { data: observer.getCurrentResult().data, close };
}

it('reads a closed screen again after the log changed, and only then', async () => {
  const client = createQueryClient();
  const read = vi.fn().mockReturnValueOnce('3 dives').mockReturnValue('2 dives');
  const key = queryKeys.statistics();
  (await open(client, key, read)).close();

  const unchanged = await open(client, key, read);
  expect(unchanged.data).toBe('3 dives');
  expect(read).toHaveBeenCalledOnce();
  unchanged.close();

  await client.invalidateQueries({ queryKey: queryKeys.logData() });
  expect(read).toHaveBeenCalledOnce();
  expect((await open(client, key, read)).data).toBe('2 dives');
});

it('keeps the load, the settings and the account out of a change to the log', async () => {
  const client = createQueryClient();
  const others = [queryKeys.log(), queryKeys.settings(), queryKeys.ssiAccount(), queryKeys.gitConfig()];
  const derived = [
    queryKeys.dives(),
    queryKeys.equipment(),
    queryKeys.profile(1, 0, { gfLow: 30, gfHigh: 75 }),
    queryKeys.surfaceGf(null, { gfLow: 30, gfHigh: 75 }, 1013),
  ];
  for (const key of [...others, ...derived]) client.setQueryData(key, 'read');
  await client.invalidateQueries({ queryKey: queryKeys.logData() });
  const invalidated = (key: QueryKey) => client.getQueryState(key)?.isInvalidated;
  expect(others.map(invalidated)).toEqual(others.map(() => false));
  expect(derived.map(invalidated)).toEqual(derived.map(() => true));
});

it('forgets the diver with the account, not the site catalogue', async () => {
  const client = createQueryClient();
  const personal = [queryKeys.ssiCards(), queryKeys.ssiLogbook(), queryKeys.ssiDownload()];
  const shared = [queryKeys.ssiSiteIndex(), queryKeys.ssiSiteLookups(), queryKeys.ssiSiteDetail(7)];
  for (const key of [...personal, ...shared]) client.setQueryData(key, 'read');
  await client.resetQueries({ queryKey: queryKeys.ssiPersonal() });
  expect(personal.map((key) => client.getQueryData(key))).toEqual([undefined, undefined, undefined]);
  expect(shared.map((key) => client.getQueryData(key))).toEqual(['read', 'read', 'read']);
});
