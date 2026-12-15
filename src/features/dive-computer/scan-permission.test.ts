// AI-generated (Claude)
import { expect, it, vi } from 'vitest';
import { ScanPermission } from './scan-permission';

it('ignores permission after cleanup and superseded requests', async () => {
  const request = new ScanPermission();
  const start = vi.fn();
  const fail = vi.fn();
  const first = request.request(async () => true, start, fail);
  request.cancel();
  await first;
  expect(start).not.toHaveBeenCalled();
  await Promise.all([
    request.request(async () => true, start, fail),
    request.request(async () => false, start, fail),
  ]);
  expect(start).toHaveBeenCalledExactlyOnceWith(false);
  await request.request(async () => { throw new Error('permission'); }, start, fail);
  expect(fail).toHaveBeenCalledOnce();
});
