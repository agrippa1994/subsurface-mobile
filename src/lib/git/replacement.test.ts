// AI-generated (Claude)
import { expect, it, vi } from 'vitest';
import {
  getHistoryState, importFile, replaceLogbook, undo, updateDive, withLogbookReplacement,
} from '../../../modules/ssrf-core/src';
import { installRemoteLog } from './sync';

const call = vi.hoisted(() => vi.fn(() => JSON.stringify({ ok: true, result: { revision: 1 } })));
vi.mock('../../../modules/ssrf-core/src/SsrfCoreModule', () => ({ default: { call } }));

it.each([true, false])('guards installation through cache publication, branch failure = %s', async fail => {
  const assertLocked = () => {
    expect(() => updateDive(1, { notes: 'stale' })).toThrow('busy');
    expect(() => importFile('other')).toThrow('busy');
    expect(() => replaceLogbook('other', 'working', false)).toThrow('busy');
    expect(() => undo()).toThrow('busy');
    expect(getHistoryState().revision).toBe(1);
  };
  const publish = vi.fn(async () => { assertLocked(); });
  const result = withLogbookReplacement('busy', install =>
    installRemoteLog('remote', async () => {
      await Promise.resolve();
      assertLocked();
      if (fail) throw new Error('branch failed');
    }, {
      backup: () => 'previous',
      replace: source => install(source, 'working'),
      revision: () => getHistoryState().revision,
      publish,
      remove: () => {},
    }),
  );
  if (fail) await expect(result).rejects.toThrow('branch failed');
  else await result;
  expect(publish).toHaveBeenCalledOnce();
  expect(() => updateDive(1, { notes: 'fresh' })).not.toThrow();
});
