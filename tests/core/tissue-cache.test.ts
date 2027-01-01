// AI-generated (Claude)
// The tissues kept between calls (src/core/tissue-cache.ts) change no answer: a core that has
// them says what one says that has just been started, also after the dives before have changed.

import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { tempDir } from '../harness/fixtures';
import { writeLargeLog } from '../harness/large-log';
import { SsrfHost } from '../harness/ssrf-host';

const open: SsrfHost[] = [];
function start(): SsrfHost {
  const host = new SsrfHost();
  open.push(host);
  return host;
}
afterEach(async () => {
  await Promise.all(open.splice(0).map((host) => host.close()));
});

/** What `host` says of a dive by its place in the log, without ids. */
async function answers(host: SsrfHost, at: number) {
  const { id } = (await host.listDives())[at];
  return {
    profile: await host.getProfile(id, 0, { gfLow: 30, gfHigh: 70 }),
    surface: { ...(await host.surfaceGf({ id, gfLow: 30, gfHigh: 70 })), diveId: 0 },
  };
}

/** The same of a core that has read nothing but the file. */
async function fresh(host: SsrfHost, at: number) {
  const path = join(tempDir(), 'log.ssrf');
  await host.saveToXML(path);
  const other = start();
  await other.loadFromXML(path);
  return answers(other, at);
}

describe('the tissues kept between calls', () => {
  it('are those of the dives as they are now', async () => {
    const host = start();
    // A dive a day: each starts with what all those before it have left.
    await host.loadFromXML(writeLargeLog(12));
    const last = 11;
    const before = await answers(host, last);
    expect(await answers(host, last)).toEqual(before);
    expect(await fresh(host, last)).toEqual(before);

    // Closer to the last one, the dive before it leaves more.
    const dives = await host.listDives();
    await host.updateDive(dives[last - 1].id, { when: dives[last].when - 3 * 3600 });
    const moved = await answers(host, last);
    expect(moved).not.toEqual(before);
    expect(moved).toEqual(await fresh(host, last));

    await host.deleteDive((await host.listDives())[last - 1].id);
    expect(await answers(host, last - 1)).toEqual(await fresh(host, last - 1));

    await host.undo();
    await host.undo();
    expect(await answers(host, last)).toEqual(before);
  });
});
