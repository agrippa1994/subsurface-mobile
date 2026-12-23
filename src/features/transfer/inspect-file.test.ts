// AI-generated (Claude)
import { expect, it, vi } from 'vitest';

import type { SharedDive } from '@/models';
import { inspectFile } from './inspect-file';

vi.mock('@/lib/logbook-file', () => ({ isBackup: (path: string) => path.endsWith('.zip') }));

const shared = { overlaps: [] } as unknown as SharedDive;

it('takes a shared dive for one, whatever its name', async () => {
  const read = async () => shared;
  expect(await inspectFile('/a/dive.ssrf', read)).toEqual({ kind: 'shared', shared });
  expect(await inspectFile('/a/dive', read)).toEqual({ kind: 'shared', shared });
});

it('does not read a backup for a dive', async () => {
  const read = vi.fn(async () => null);
  expect(await inspectFile('/a/book.zip', read)).toEqual({ kind: 'backup' });
  expect(read).not.toHaveBeenCalled();
});

it('goes by the name otherwise', async () => {
  const read = async () => null;
  expect(await inspectFile('/a.b/import #1.ssrf', read)).toEqual({ kind: 'logbook' });
  expect(await inspectFile('/a.ssrf/dives.sde', read)).toEqual({ kind: 'dives' });
});
