// AI-generated (Claude)
import { matchLogbook, selectedGroups } from '../src/models/photo-matches';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  captureStart,
  parsePhotoURI,
  parseSeconds,
  photoPromotions,
  photoURI,
} from '../src/models/dive-photos';
import { fixture, tempDir } from './harness/fixtures';
import { SsrfHost } from './harness/ssrf-host';

const cloud = "é/水 #?%&'<>+!(*)";
const filename = photoURI({ cloud, local: 'device' });
const local = photoURI({ local: 'id/L0/001' });

it('encodes opaque identifiers and ignores unsupported links', () => {
  expect(parsePhotoURI(filename)).toEqual({ cloud: true, id: cloud });
  expect(parsePhotoURI(local)).toEqual({ cloud: false, id: 'id/L0/001' });
  expect(parsePhotoURI('ssrf-photos://v1/cloud/%XX')).toBeNull();
  expect(parsePhotoURI('ssrf-photos://v2/cloud/id')).toBeNull();
  expect(captureStart(10000, 3600, -30)).toBe(6430);
});

it('takes only whole seconds that fit the core', () => {
  expect(['0', ' +90 ', '-3600', '2147483647'].map(parseSeconds)).toEqual([0, 90, -3600, 2147483647]);
  for (const text of ['', '-', '1.5', '1,5', '1e3', '0x10', 'ten', '2147483648', '-2147483648']) {
    expect(parseSeconds(text)).toBeNull();
  }
});

it('round trips links, rebases a merge, preserves desktop GPS and supports undo', async () => {
  const host = new SsrfHost();
  const file = join(tempDir(), 'pictures.ssrf');
  writeFileSync(
    file,
    readFileSync(fixture('test0b.xml'), 'utf8').replace(
      '</dive>',
      "<picture filename='/dcim/rock &amp; roll.jpg' gps='48.123456 16.123456'/><picture filename='ssrf-photos://v2/new/id'/></dive>",
    ),
  );
  try {
    await host.loadFromXML(file);
    const [a, b] = (await host.listDives()).sort((x, y) => x.when - y.when);
    const count = async (id: number) =>
      (await host.listDives()).find((d) => d.id === id)?.mediaCount;
    for (const id of ['%XX', '%00', '%FF', 'a/b', 'x:y', '']) {
      const bad = 'ssrf-photos://v1/local/' + id;
      expect(parsePhotoURI(bad)).toBeNull();
      await expect(host.updateDive(a.id, { media: { add: [{ filename: bad, offsetSec: 0 }] } })).rejects.toThrow();
    }
    expect(a.mediaCount).toBe(2);
    expect(b.mediaCount).toBe(0);
    const first = { filename, offsetSec: -17 };
    const second = { filename: local, offsetSec: 75 };
    await host.updateDive(a.id, { media: { add: [first] } });
    await host.updateDive(b.id, { media: { add: [second] } });
    await host.updateDive(a.id, { media: { remove: filename, add: [] } });
    expect(await count(a.id)).toBe(2);
    await host.undo();
    expect(await count(a.id)).toBe(3);
    expect((await host.getDive(a.id)).pictures).toContainEqual(first);
    await host.redo();
    expect((await host.getDive(a.id)).pictures).toHaveLength(2);
    await host.undo();
    await expect(
      host.updateDive(a.id, {
        media: { remove: filename, add: [{ filename: local, offsetSec: 1.5 }] },
      }),
    ).rejects.toThrow();
    expect((await host.getDive(a.id)).pictures).toContainEqual(first);
    await host.updateDive(a.id, {
      media: { remove: filename, add: [{ ...first, offsetSec: -65 }] },
    });
    const merged = await host.mergeDives([a.id, b.id]);
    await host.updateDive(merged.id, { notes: 'edited' });
    await host.saveToXML(file);
    expect(readFileSync(file, 'utf8')).toContain("gps='48.123456 16.123456'");
    await host.loadFromXML(file);
    const dive = await host.getDive((await host.listDives()).find((d) => d.when === a.when)!.id);
    expect(await count(dive.id)).toBe(4);
    expect(dive.pictures).toEqual([
      { ...first, offsetSec: -65 },
      { filename: '/dcim/rock & roll.jpg', offsetSec: 0 },
      { filename: 'ssrf-photos://v2/new/id', offsetSec: 0 },
      { ...second, offsetSec: 75 + b.when - a.when },
    ]);
  } finally {
    await host.close();
  }
});

it('retries local links silently and accepts only accessible assets with cloud IDs', async () => {
  let access = 'denied';
  let mapped = false;
  let calls = 0;
  const library = {
    async access(request: boolean) {
      expect(request).toBe(false);
      return access;
    },
    async lookup(ids: string[]) {
      calls++;
      expect(ids).toEqual(['id/L0/001', 'missing']);
      return [{ local: 'id/L0/001', cloud: mapped ? cloud : undefined, video: false, duration: 0 }];
    },
  };
  const names = [
    local,
    local,
    filename,
    photoURI({ local: 'missing' }),
    'file.jpg',
    'ssrf-photos://v1/local/%FF',
  ];
  expect(await photoPromotions(names, library, () => true)).toEqual({});
  expect(calls).toBe(0);
  access = 'limited';
  expect(await photoPromotions(names, library, () => true)).toEqual({});
  mapped = true;
  expect(await photoPromotions(names, library, () => true)).toEqual({ [local]: filename });
  let current = true;
  expect(
    await photoPromotions(
      names,
      {
        ...library,
        async lookup(ids) {
          current = false;
          return library.lookup(ids);
        },
      },
      () => current,
    ),
  ).toEqual({});
});

it('promotes across dives in one reversible save without reviving removed links or losing timing', async () => {
  const host = new SsrfHost();
  const file = join(tempDir(), 'promotion.ssrf');
  const removed = photoURI({ local: 'removed' });
  const unrelated = photoURI({ local: 'pending' });
  writeFileSync(
    file,
    readFileSync(fixture('test0b.xml'), 'utf8').replace(
      '</dive>',
      `<picture filename='${local}' gps='48.123456 16.123456' offset='-0:03 min'/><picture filename='desktop.jpg'/></dive>`,
    ),
  );
  try {
    await host.loadFromXML(file);
    const [a, b, c] = (await host.listDives()).sort((x, y) => x.when - y.when);
    await host.updateDive(b.id, {
      media: {
        add: [
          { filename: local, offsetSec: 1 },
          { filename: removed, offsetSec: 0 },
        ],
      },
    });
    await host.updateDive(c.id, {
      media: {
        add: [
          { filename: local, offsetSec: 2 },
          { filename, offsetSec: 5 },
          { filename: unrelated, offsetSec: 0 },
        ],
      },
    });
    const pending = () => host.call<string[]>('localPhotoLinks');
    expect(await pending()).toEqual([local, removed, unrelated].sort());
    await host.updateDive(b.id, { media: { remove: removed, add: [] } });
    await host.updateDive(b.id, {
      media: { remove: local, add: [{ filename: local, offsetSec: 79 }] },
    });
    const before = await host.getHistoryState();
    const promote = () =>
      host.call<number>('promotePhotoLinks', {
        links: { [local]: filename, [removed]: photoURI({ local: 'removed', cloud: 'gone' }) },
      });
    expect(await promote()).toBe(2);
    expect(await promote()).toBe(0);
    expect((await host.getHistoryState()).undoDepth).toBe(before.undoDepth + 1);
    expect((await host.undo()).entry.kind).toBe('promotePhotoLinks');
    expect((await host.getDive(b.id)).pictures).toEqual([{ filename: local, offsetSec: 79 }]);
    await host.redo();
    await host.saveToXML(file);
    expect(readFileSync(file, 'utf8')).toContain("gps='48.123456 16.123456'");
    await host.loadFromXML(file);
    const read = async (when: number) =>
      (await host.getDive((await host.listDives()).find((d) => d.when === when)!.id)).pictures;
    expect(await read(a.when)).toEqual([
      { filename, offsetSec: -3 },
      { filename: 'desktop.jpg', offsetSec: 0 },
    ]);
    expect(await read(b.when)).toEqual([{ filename, offsetSec: 79 }]);
    expect(await read(c.when)).toEqual([
      { filename: unrelated, offsetSec: 0 },
      { filename: local, offsetSec: 2 },
      { filename, offsetSec: 5 },
    ]);
  } finally {
    await host.close();
  }
});

it('matches the whole log, reviews overlaps, and commits one reversible batch', async () => {
  const host = new SsrfHost();
  const file = join(tempDir(), 'all.ssrf');
  try {
    await host.loadFromXML(fixture('test0b.xml'));
    const [a, b, c, d] = (await host.listDives()).sort((x, y) => x.when - y.when);
    const dives = [
      { ...a, when: 4000, durationSec: 100 },
      { ...b, when: 4050, durationSec: 100 },
      { ...c, planned: true },
      { ...d, invalid: true },
    ];
    const photo = { local: 'first', time: 390, video: false, duration: 0 };
    const movie = {
      ...photo,
      local: 'last',
      cloud: 'new/cloud',
      time: 540,
      video: true,
      duration: 20,
    };
    const shared = { ...photo, local: 'shared', time: 460 };
    const ranges: number[][] = [];
    const source = {
      read: (id: number) => ({
        dcs: [{ timezoneOffset: 3600 }],
        pictures:
          id === c.id
            ? [
                { filename: local, offsetSec: 0 },
                { filename, offsetSec: 0 },
              ]
            : [],
      }),
      matches: async (start: number, end: number) => {
        ranges.push([start, end]);
        return [
          photo,
          photo,
          shared,
          movie,
          { ...photo, local: 'id/L0/001', cloud: 'promoted' },
          { ...photo, local: 'cloud-duplicate', cloud },
          { ...photo, local: 'formerly-cloud' },
          { ...photo, local: 'outside', time: 541 },
          { ...photo, local: 'undated', time: undefined },
        ];
      },
      resolve: async () => ({ ...photo, local: 'formerly-cloud' }),
    };
    expect(
      await matchLogbook(
        dives,
        10,
        source,
        () => false,
        () => {},
      ),
    ).toEqual([]);
    const matches = await matchLogbook(
      dives,
      10,
      source,
      () => true,
      () => {},
    );
    expect(ranges).toEqual([[390, 540]]);
    const batches: number[] = [];
    const batched = {
      ...source,
      read: () => ({
        dcs: [{ timezoneOffset: 3600 }],
        pictures: Array.from({ length: 450 }, (_, i) => ({
          filename: photoURI({ cloud: String(i), local: 'old' }), offsetSec: 0,
        })),
      }),
      matches: async () => [photo],
      resolveCloudIDs: async (ids: string[]) => {
        batches.push(ids.length);
        return ids.includes('210') ? [photo.local] : [];
      },
    };
    expect(await matchLogbook(dives, 10, batched, () => true, () => {})).toEqual([]);
    expect(batches).toEqual([200, 200]);
    batches.length = 0;
    expect(await matchLogbook(dives, 10, batched, () => !batches.length, () => {})).toEqual([]);
    expect(batches).toEqual([200]);
    expect(matches.map((m) => m.selected)).toEqual([b.id, undefined, a.id]);
    expect(matches[1].options.map((o) => o.offsetSec)).toEqual([70, 20]);
    expect(selectedGroups(matches).flatMap((g) => g.add)).toHaveLength(2);
    matches[1].selected = b.id;
    const groups = selectedGroups(matches);
    // As src/lib/photo-linking.ts does it.
    const batch = (input: typeof groups) =>
      host.updateDives(
        input.map(({ id, add }) => ({ id, patch: { media: { add } } })),
        { exclusive: true, historyKind: 'linkDiveMedia' },
      );
    await expect(batch([groups[0], { ...groups[1], id: 999999 }])).rejects.toThrow();
    expect((await host.getDive(b.id)).pictures).toEqual([]);
    await batch(groups);
    expect((await host.getHistoryState()).undoDepth).toBe(1);
    await expect(batch(groups)).rejects.toThrow();
    expect((await host.undo()).entry.kind).toBe('linkDiveMedia');
    expect((await host.getDive(a.id)).pictures).toEqual([]);
    expect((await host.getDive(b.id)).pictures).toEqual([]);
    await host.redo();
    await host.saveToXML(file);
    await host.loadFromXML(file);
    const rows = (await host.listDives()).sort((x, y) => x.when - y.when);
    expect(rows.map((row) => row.mediaCount)).toEqual([1, 2, 0, 0]);
    expect((await host.getDive(rows[1].id)).pictures).toEqual([
      { filename: photoURI(shared), offsetSec: 20 },
      { filename: photoURI(movie), offsetSec: 100 },
    ]);
  } finally {
    await host.close();
  }
});
