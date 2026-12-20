// AI-generated (Claude)
import { expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, tempDir } from './harness/fixtures';
import { SsrfHost } from './harness/ssrf-host';

it('keeps working bytes, IDs and history on parse or installation failure', async () => {
  const host = new SsrfHost();
  const path = join(tempDir(), 'working.ssrf');
  const source = fixture('test0b.xml');
  const bad = join(tempDir(), 'bad.ssrf');
  writeFileSync(bad, '<recipe/>');
  try {
    await host.loadFromXML(source);
    const [dive] = await host.listDives();
    await host.updateDive(dive.id, { notes: 'keep' });
    await host.saveToXML(path);
    const before = readFileSync(path);
    const history = await host.call('historyState');
    const selection = await host.call('host.selection');
    expect(selection).toMatchObject({ count: 1 });
    await expect(host.call('replaceLogbook', { source: bad, path })).rejects.toThrow();
    await expect(
      host.call('replaceLogbook', { source, path: path + '/missing' }),
    ).rejects.toThrow();
    expect(await host.call('host.selection')).toEqual(selection);
    expect(await host.call('historyState')).toEqual(history);
    expect((await host.getDive(dive.id)).notes).toBe('keep');
    expect(readFileSync(path)).toEqual(before);
    await host.call('replaceLogbook', { source, path, preserveBytes: true });
    expect(readFileSync(path)).toEqual(readFileSync(source));
    await host.call('replaceLogbook', { source, path, preserveBytes: false });
    expect((await host.loadFromXML(path)).dives).toBeGreaterThan(0);
  } finally {
    await host.close();
  }
});

it('preserves reserved gear references and user tags through native SSRF serialization', async () => {
  const host = new SsrfHost();
  const path = join(tempDir(), 'tagged.ssrf');
  const tags = ['gear:12345678-1234-4123-a123-123456789abc', 'reef'];
  try {
    await host.loadFromXML(fixture('test0b.xml'));
    const [dive] = await host.listDives();
    await host.updateDive(dive.id, { tags });
    await host.saveToXML(path);
    await host.loadFromXML(path);
    const [loaded] = await host.listDives();
    expect((await host.getDive(loaded.id)).tags.sort()).toEqual(tags);
  } finally {
    await host.close();
  }
});
