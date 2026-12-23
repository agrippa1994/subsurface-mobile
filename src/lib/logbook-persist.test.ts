// AI-generated (Claude)
// Writing the logbook file. The native module is mocked: what is under test is when a
// write is attempted, where it goes and how a write that cannot happen is reported - not
// the serialization itself, which the module-driven suite in tests/ covers.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const saveToXML = vi.fn<(path: string) => void>();

vi.mock('../../modules/ssrf-core/src', () => ({
  saveToXML: (path: string) => saveToXML(path),
}));

const { flush, markChanged, setPersistTarget, subscribeSaveFailures } =
  await import('./logbook-persist');

beforeEach(() => {
  saveToXML.mockReset();
  setPersistTarget('/logbook.ssrf');
});

afterEach(async () => {
  saveToXML.mockReset();
  // Leave no failure behind for the next test to trip over.
  setPersistTarget('/logbook.ssrf');
  await flush().catch(() => undefined);
});

describe('flush', () => {
  it('writes the logbook the target points at', async () => {
    markChanged();
    await flush();
    expect(saveToXML).toHaveBeenCalledExactlyOnceWith('/logbook.ssrf');
  });

  it('writes once for a burst of edits', async () => {
    markChanged();
    markChanged();
    markChanged();
    await flush();
    expect(saveToXML).toHaveBeenCalledTimes(1);
  });

  it('has nothing to do when no edit is waiting', async () => {
    await flush();
    expect(saveToXML).not.toHaveBeenCalled();
  });

  it('reports what the write failed on', async () => {
    saveToXML.mockImplementation(() => {
      throw new Error('disk full');
    });
    markChanged();
    await expect(flush()).rejects.toThrow('disk full');
  });

  // The bug this guards: an import into a logbook that was not open yet
  // scheduled a save, the save found no target and returned quietly, and the
  // screen showed "Import complete" for a change that reached no file.
  it('fails rather than silently skipping a change with no logbook open', async () => {
    setPersistTarget(null);
    markChanged();
    await expect(flush()).rejects.toThrow(/no logbook is open/i);
    expect(saveToXML).not.toHaveBeenCalled();
  });

  it('retries a failed write once a target is available', async () => {
    setPersistTarget(null);
    markChanged();
    await expect(flush()).rejects.toThrow();

    setPersistTarget('/logbook.ssrf');
    await expect(flush()).resolves.toBeUndefined();
    expect(saveToXML).toHaveBeenCalledOnce();
  });
});

it('tells the listeners of every failed write, and of nothing else', async () => {
  const failures: unknown[] = [];
  const unsubscribe = subscribeSaveFailures((error) => failures.push(error));
  const full = new Error('disk full');
  saveToXML.mockImplementation(() => {
    throw full;
  });
  markChanged();
  await expect(flush()).rejects.toBe(full);
  await expect(flush()).rejects.toBe(full);
  expect(failures).toEqual([full, full]);
  saveToXML.mockImplementation(() => undefined);
  await flush();
  unsubscribe();
  expect(failures).toHaveLength(2);
});

it('retains the write across repeated failures until it reaches disk', async () => {
  saveToXML.mockImplementation(() => { throw new Error('disk full'); });
  markChanged();
  await expect(flush()).rejects.toThrow('disk full');
  await expect(flush()).rejects.toThrow('disk full');
  saveToXML.mockImplementation(() => undefined);
  await flush();
  await flush();
  expect(saveToXML).toHaveBeenCalledTimes(3);
});

// A development refresh re-evaluates this module while the native log, and
// anything not yet saved from it, lives on. A fresh copy must not forget it.
describe('a module refresh', () => {
  async function refreshed() {
    vi.resetModules();
    return import('./logbook-persist');
  }

  it('keeps the open logbook and saves nothing when nothing was pending', async () => {
    const before = await import('./logbook-persist');
    const stamp = before.logbookStamp();
    const after = await refreshed();
    expect(after.persistTarget()).toBe('/logbook.ssrf');
    expect(after.unchangedSince(stamp)).toBe(true);
    expect(after.hasPendingChanges()).toBe(false);
    await after.flush();
    expect(saveToXML).not.toHaveBeenCalled();
  });

  it('keeps a failed save pending and writes it to the same logbook', async () => {
    saveToXML.mockImplementationOnce(() => {
      throw new Error('disk full');
    });
    markChanged();
    await expect(flush()).rejects.toThrow('disk full');
    const after = await refreshed();
    expect(after.hasPendingChanges()).toBe(true);
    await after.flush();
    expect(saveToXML).toHaveBeenLastCalledWith('/logbook.ssrf');
    expect(after.hasPendingChanges()).toBe(false);
  });

  it('keeps the dives removed from the open logbook', async () => {
    (await import('./logbook-persist')).recordRemovedDives([7]);
    const after = await refreshed();
    expect(after.removedDives()).toEqual(new Set([7]));
    // Opening another logbook is a new identity: its ids start over.
    after.setPersistTarget('/other.ssrf');
    expect(after.removedDives().size).toBe(0);
  });
});

describe('a stamp', () => {
  it('tells a change from another logbook, at the same path too', async () => {
    const { logbookStamp, sameLogbook, unchangedSince } = await import('./logbook-persist');
    const stamp = logbookStamp();
    expect(unchangedSince(stamp)).toBe(true);
    markChanged();
    expect(unchangedSince(stamp)).toBe(false);
    expect(sameLogbook(stamp)).toBe(true);
    setPersistTarget('/logbook.ssrf');
    expect(sameLogbook(stamp)).toBe(false);
  });

  it('taken before the first load is of the logbook that load opens', async () => {
    const { logbookStamp, sameLogbook, unchangedSince } = await import('./logbook-persist');
    setPersistTarget(null);
    const stamp = logbookStamp();
    expect(sameLogbook(stamp)).toBe(false);
    setPersistTarget('/logbook.ssrf');
    expect(unchangedSince(stamp)).toBe(true);
  });
});
