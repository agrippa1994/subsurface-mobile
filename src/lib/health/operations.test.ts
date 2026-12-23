// AI-generated (Claude)
import { expect, it, vi } from 'vitest';
import { HealthOperations } from './operations';

it('cancels the queued pass and waits for in-flight work before removal', async () => {
  const calls: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queue = new HealthOperations<string>(async (name, cancelled) => {
    calls.push(name);
    await gate;
    if (!cancelled()) calls.push('next write');
    return !cancelled();
  });
  queue.enable(true);
  const running = queue.sync('first');
  await Promise.resolve();
  const queued = queue.sync('second');
  const removal = queue.remove(async () => calls.push('remove'));
  expect(calls).toEqual(['first']);
  release();
  await removal;
  expect(await running).toBe(false);
  expect(await queued).toBe(false);
  expect(await queue.sync('off')).toBe(false);
  expect(calls).toEqual(['first', 'remove']);
});

it('coalesces requests and returns actual failure to every caller', async () => {
  const run = vi.fn(async () => false);
  const queue = new HealthOperations<number>(run);
  queue.enable(true);
  expect(await Promise.all([queue.sync(1), queue.sync(2)])).toEqual([false, false]);
  expect(run).toHaveBeenCalledTimes(1);
  expect(run.mock.calls[0]).toContain(2);
});

it('propagates partial removal failure and keeps sync disabled', async () => {
  const queue = new HealthOperations(async () => true);
  queue.enable(true);
  await expect(
    queue.remove(async () => {
      throw Error('partial');
    }),
  ).rejects.toThrow('partial');
  expect(await queue.sync(1)).toBe(false);
});
