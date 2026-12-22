import { appendClipboard } from './clipboard';
import { it, expect, vi } from 'vitest';
import { paste, propose, copyList, applyPacking, type Packing } from '@/models/packing';
import { destination } from './destination';
import { progressQueue } from './progress';

const trip: Packing = {
  id: 'a',
  name: 'Sea',
  template: false,
  lines: paste('Mask\nFins', 'Carry-on'),
};
const template = copyList(trip, 'b', 'Base', true);
const book = { revision: '0', packing: [template, trip] };
it('rejects invalid editor URLs and allows only templates as trip sources', () => {
  for (const route of [
    { mode: 'bad' },
    { mode: 'edit' },
    { mode: 'duplicate', id: 'missing' },
    { id: 'missing' },
    { mode: 'trip', id: 'a' },
  ])
    expect(destination(book.packing, route).kind).toBe('invalid');
  expect(destination(book.packing, { mode: 'trip', id: 'b' })).toEqual({
    kind: 'editor',
    target: { mode: 'trip', source: template },
  });
});
it('keeps signs and decimals when stripping nested list prefixes', () => {
  expect(
    paste('• -5°C gloves\n- [x] 1.5 mm hood\n1.\u00a0Boots\n☐Mask\n−2°C').map((l) => l.label),
  ).toEqual(['-5°C gloves', '1.5 mm hood', 'Boots', 'Mask', '−2°C']);
});
it('upgrades a packed row in place, flags ambiguous matches and never folds renamed rows', () => {
  const original = { ...trip.lines[0], packed: true };
  const gear = { ...paste(' MASK ')[0], gear: 'a' };
  expect(propose([original, trip.lines[1]], [gear]).lines).toEqual([
    { ...original, gear: 'a' },
    trip.lines[1],
  ]);
  const pair = [gear, { ...gear, gear: 'b' }];
  expect(propose([original], pair).conflict).toBe('Mask');
  expect(propose(pair, []).lines).toEqual(pair);
  expect(propose([original, { ...trip.lines[1], label: ' mask ' }], []).conflict).toBeTruthy();
});
it('keeps a pending text batch independent of picker confirmation and commits the preview', () => {
  const selected = propose(trip.lines, paste('Tank\nFins'));
  const preview = propose(selected.lines, paste('Boots\nTank'));
  expect(selected.lines.map((l) => l.label)).toEqual(['Mask', 'Fins', 'Tank']);
  const next = applyPacking(book.packing, {
    kind: 'save',
    list: { ...trip, lines: preview.lines },
  });
  expect(next[1].lines.map((l) => l.label)).toEqual(['Mask', 'Fins', 'Tank', 'Boots']);
  expect(next[0]).toBe(template);
  expect(trip.lines).toHaveLength(2);
});
it('coalesces rapid taps and a double toggle against the newly committed revision', async () => {
  const saved = vi.fn(),
    display = vi.fn();
  const write = vi.fn(async (base: typeof book, packing: Packing[]) => ({
    packing,
    revision: String(+base.revision + 1),
  }));
  const enqueue = progressQueue(write, saved, display, () => {
    throw Error('unexpected rejection');
  });
  for (const index of [0, 1, 0]) enqueue(book, { kind: 'toggle', id: 'a', index });
  expect(display.mock.calls[2][0][1].lines.map((l: { packed: boolean }) => l.packed)).toEqual([
    false,
    true,
  ]);
  await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(2));
  expect(write.mock.calls[1][0].revision).toBe('1');
  expect(saved.mock.calls[1][0].packing[1].lines.map((l: { packed: boolean }) => l.packed)).toEqual(
    [false, true],
  );
  expect(display).toHaveBeenLastCalledWith(undefined);
});
it('retains failed progress for retry without changing the expected revision', async () => {
  const failed = vi.fn(),
    saved = vi.fn();
  const write = vi
    .fn(async (base: typeof book, packing: Packing[]) => ({ ...base, packing }))
    .mockRejectedValueOnce(Error('locked'));
  const enqueue = progressQueue(write, saved, vi.fn(), failed);
  enqueue(book, { kind: 'toggle', id: 'a', index: 0 });
  await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
  failed.mock.calls[0][1]();
  await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(write.mock.calls[1]).toEqual(write.mock.calls[0]);
});

it('appends clipboard results to the latest text after a delayed permission prompt', async () => {
  let text = 'First';
  let finish: (value: string) => void = () => {};
  const read = new Promise<string>((resolve) => {
    finish = resolve;
  });
  const result = appendClipboard(
    () => read,
    (append) => {
      text = append(text);
    },
  );
  text += '\nTyped while waiting';
  finish('• Mask');
  expect(await result).toBe(true);
  expect(text).toBe('First\nTyped while waiting\n• Mask');
});
