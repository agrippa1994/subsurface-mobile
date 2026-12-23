// AI-generated (Claude)
import { expect, it } from 'vitest';

import type { Dive } from '@/models';
import { closeSharedDive, openedSharedDive, openSharedDive } from './opened-shared-dive';

const dive = { number: 42 } as Dive;

it('keeps the import waiting until the editor is done', async () => {
  const delivery = openSharedDive('/a.ssrf', dive);
  const opened = openedSharedDive()!;
  expect(opened).toMatchObject({ path: '/a.ssrf', dive });
  closeSharedDive(opened, 'success');
  // The screen goes away after saving, which must not undo that.
  closeSharedDive(opened, 'cancelled');
  expect(await delivery).toBe('success');
  expect(openedSharedDive()).toBeNull();
});

it('lets go of a dive when another is opened', async () => {
  const first = openSharedDive('/a.ssrf', dive);
  const opened = openedSharedDive()!;
  const second = openSharedDive('/b.ssrf', dive);
  expect(await first).toBe('cancelled');
  closeSharedDive(opened, 'cancelled');
  expect(openedSharedDive()?.path).toBe('/b.ssrf');
  closeSharedDive(openedSharedDive()!, 'success');
  expect(await second).toBe('success');
});
