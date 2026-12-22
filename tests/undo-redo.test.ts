// AI-generated (Claude)
// Undo and redo through the bindings: every mutation, against the file it should
// take the log back to. The file is the source of truth, so that is the comparison:
// saved before the change and saved after its undo, byte for byte.

import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { DiveSummary, HistoryStepResult, PlanInput } from '../src/models';
import { DIVES_DIR, fixture } from './harness/fixtures';
import { photoURI } from '../src/models/dive-photos';
import { SsrfHost } from './harness/ssrf-host';

const dir = mkdtempSync(join(tmpdir(), 'ssrf-undo-'));
const LOG = fixture('abitofeverything.ssrf');
const REPO_LOG = join(__dirname, '..', 'subsurface.xml');

describe('undo and redo', () => {
  const host = new SsrfHost();
  let file = 0;

  /** The log as the app would save it. */
  async function saved(): Promise<string> {
    const path = join(dir, `saved-${(file += 1)}.ssrf`);
    await host.saveToXML(path);
    return readFileSync(path, 'utf8');
  }

  /** A change must undo to the file before it and redo to the file after it. */
  async function expectReversible(
    kind: string,
    change: () => Promise<unknown>,
  ): Promise<{ undone: HistoryStepResult; redone: HistoryStepResult }> {
    const before = await saved();
    const depth = (await host.getHistoryState()).undoDepth;
    await change();
    const state = await host.getHistoryState();
    expect(state.undo?.kind).toBe(kind);
    expect(state.undoDepth).toBe(depth + 1);
    const after = await saved();
    expect(after).not.toBe(before);

    const undone = await host.undo();
    expect(undone.entry.kind).toBe(kind);
    expect(undone.idsKept).toBe(true);
    expect(await saved()).toBe(before);

    const redone = await host.redo();
    expect(redone.entry.serial).toBe(undone.entry.serial);
    expect(redone.idsKept).toBe(true);
    expect(await saved()).toBe(after);

    await host.undo();
    return { undone, redone };
  }

  const dives = () => host.listDives();

  beforeAll(async () => {
    await host.configure();
  });

  beforeEach(async () => {
    await host.loadFromXML(LOG);
  });

  it('stages the whole batch and records one reversible edit', async () => {
    const rows = (await dives()).slice(0, 3).map((before) => ({
      id: before.id,
      before,
      patch: { buddy: 'Bulk buddy', addTags: ['Bulk'] },
    }));
    const before = await saved();
    await expect(host.call('bulkEdit', { rows: [...rows, rows[0]] })).rejects.toThrow();
    expect(await saved()).toBe(before);
    expect((await host.getHistoryState()).undoDepth).toBe(0);
    await expectReversible('bulkEdit', () => host.call('bulkEdit', { rows }));
  });

  it('patches several dives as one step, and none if one is refused', async () => {
    const [a, b, c] = await dives();
    const before = await saved();
    for (const last of [
      { id: c.id, patch: { siteUuid: 4242424 } },
      { id: c.id, patch: { when: 0 } },
      { id: a.id, patch: { notes: 'twice' } },
      { id: 999999, patch: { notes: 'gone' } },
      { id: c.id } as never,
    ]) {
      const rows = [
        { id: a.id, patch: { notes: 'first', siteUuid: 0, when: a.when + 60 } },
        { id: b.id, patch: { rating: 5 } },
        last,
      ];
      await expect(host.updateDives(rows)).rejects.toThrow();
    }
    expect(await saved()).toBe(before);
    expect((await host.getHistoryState()).undoDepth).toBe(0);

    const rows = [c, a, b].map((dive) => ({ id: dive.id, patch: { notes: 'batch' } }));
    await expectReversible('bulkEdit', async () => {
      expect((await host.updateDives(rows)).map((dive) => dive.id)).toEqual([c.id, a.id, b.id]);
    });
    expect((await host.getHistoryState()).redo?.diveCount).toBe(3);
    await expectReversible('updateDive', () =>
      host.updateDives([{ id: a.id, patch: { notes: 'one' } }]),
    );
    expect((await host.getHistoryState()).redo?.diveNumber).toBe(a.number);
  });

  it('gives what single edits give, a date that reorders the log included', async () => {
    const list = await dives();
    const patches = list.slice(0, 4).map((dive, i) => ({
      id: dive.id,
      patch: { when: list[list.length - 1].when + (4 - i) * 86400, tags: ['late', `t${i}`] },
    }));
    for (const { id, patch } of patches) await host.updateDive(id, patch);
    const single = await saved();
    const order = (await dives()).map((dive) => dive.when);
    for (let i = 0; i < patches.length; i += 1) await host.undo();
    await host.updateDives(patches);
    expect(await saved()).toBe(single);
    expect((await dives()).map((dive) => dive.when)).toEqual(order);
  });

  it('rejects late malformed rows and protects reserved tags', async () => {
    const [a, b] = await dives();
    const before = await saved();
    for (const patch of [
      { rating: 6 },
      { tags: [] },
      { removeTags: ['gear:12345678-1234-4123-a123-123456789aaa'] },
      { addGear: ['invalid'] },
      { when: 0 },
      { number: a.number },
    ]) {
      await expect(
        host.call('bulkEdit', {
          rows: [
            { id: a.id, before: a, patch: { suit: 'new', siteUuid: 0 } },
            { id: b.id, before: b, patch },
          ],
        }),
      ).rejects.toThrow();
    }
    expect(await saved()).toBe(before);
    expect((await host.getHistoryState()).undoDepth).toBe(0);
  });

  it('moves sites, preserves computer samples and media, and restores a mixed edit', async () => {
    await host.clear();
    await host.importFile(fixture('Dive_2013-02-02-1614.xml'));
    const [d] = await dives();
    const other = await host.addDive({ when: 1700000000, durationSec: 1200, maxDepthMm: 14000 });
    const old = await host.upsertDiveSite({ name: 'Old' });
    const next = await host.upsertDiveSite({ name: 'New' });
    const id = '12345678-1234-4123-a123-123456789aaa';
    const unknown = 'gear:12345678-1234-4123-a123-123456789bbb';
    const picture = { filename: photoURI({ local: 'mixed' }), offsetSec: 21 };
    await host.updateDive(d.id, {
      siteUuid: old,
      tags: [unknown, 'Reef'],
      media: { add: [picture] },
    });
    const samples = (await host.getProfile(d.id)).entry.map((p) => p.depthMm);
    const rows = (await dives()).map((before, i) => ({
      id: before.id,
      before,
      patch: {
        siteUuid: next,
        when: before.when + 120,
        number: 900 + i,
        addGear: [id],
        removeTags: ['Reef'],
      },
    }));
    const verify = async () => {
      const moved = (await dives()).find((x) => x.when === d.when + 120)!;
      expect(moved.tags).toEqual(expect.arrayContaining([unknown, 'gear:' + id]));
      expect(moved.tags).not.toContain('Reef');
      expect(moved.number).toBe(rows.find((r) => r.id === d.id)!.patch.number);
      expect((await host.getDive(moved.id)).pictures).toContainEqual(
        expect.objectContaining(picture),
      );
      expect((await host.getDive(moved.id)).dcs[0].sampleCount).toBe(177);
      expect((await host.getProfile(moved.id)).entry.map((p) => p.depthMm)).toEqual(samples);
      expect((await host.listDiveSites()).find((s) => s.name === 'New')?.diveCount).toBe(2);
      expect((await dives()).find((x) => x.when === other.when + 120)?.siteUuid).toBe(
        moved.siteUuid,
      );
    };
    await expectReversible('bulkEdit', async () => {
      await host.call('bulkEdit', { rows });
      await verify();
    });
    await host.redo();
    await verify();
    const path = join(dir, 'mixed.ssrf');
    await host.saveToXML(path);
    await host.loadFromXML(path);
    await verify();
  });

  it('commits 5000 native edits as one history entry', async () => {
    const path = join(dir, 'many.ssrf');
    const xml = Array.from(
      { length: 5000 },
      (_, i) =>
        "<dive number='" +
        (i + 1) +
        "' date='" +
        new Date(1000000000000 + i * 86400000).toISOString().slice(0, 10) +
        "' time='09:00:00' duration='10:00 min'><depth max='10.0 m'/></dive>",
    );
    writeFileSync(path, "<divelog version='3'><dives>" + xml.join('') + '</dives></divelog>');
    await host.loadFromXML(path);
    const rows = (await dives()).map((before) => ({ id: before.id, before, patch: { rating: 4 } }));
    expect(rows.length).toBe(5000);
    expect(await host.call('bulkEdit', { rows })).toBe(5000);
    expect((await host.getHistoryState()).undoDepth).toBe(1);
    expect((await dives()).every((d) => d.rating === 4)).toBe(true);
  });

  afterAll(async () => {
    await host.close();
    expect(host.diagnostics).not.toMatch(/AddressSanitizer/);
  });

  it('round trips a bulk correction with media and gear and rejects stale previews', async () => {
    const [d] = await dives();
    const gear = 'gear:12345678-1234-4123-a123-123456789aaa';
    await host.updateDive(d.id, {
      media: { add: [{ filename: photoURI({ local: 'bulk-photo' }), offsetSec: 8 }] },
      tags: [gear],
    });
    const before = (await dives()).find((row) => row.id === d.id)!;
    const rows = [
      {
        id: d.id,
        before,
        patch: {
          when: before.when + 60,
          addTags: ['reef'],
          suit: 'Bulk suit',
          number: 654321,
        },
      },
    ];
    await host.call('bulkEdit', { rows });
    await expect(host.call('bulkEdit', { rows })).rejects.toThrow();
    const path = join(dir, 'bulk.ssrf');
    await host.saveToXML(path);
    await host.loadFromXML(path);
    expect((await dives()).find((row) => row.number === 654321)).toMatchObject({
      when: before.when + 60,
      tags: expect.arrayContaining([gear, 'reef']),
      mediaCount: before.mediaCount,
      suit: 'Bulk suit',
    });
  });

  it('starts empty, and says so when asked for what is not there', async () => {
    const state = await host.getHistoryState();
    expect(state).toMatchObject({ canUndo: false, canRedo: false, undo: null, redo: null, lastAction: 'clear' });
    await expect(host.undo()).rejects.toThrow('nothing to undo');
    await expect(host.redo()).rejects.toThrow('nothing to redo');
  });

  it('undoes and redoes an edit, naming the dive', async () => {
    const [dive] = await dives();
    await expectReversible('updateDive', () => host.updateDive(dive.id, { notes: 'edited', rating: 3 }));
    expect((await host.getHistoryState()).redo).toMatchObject({ kind: 'updateDive', diveNumber: dive.number });
  });

  it('undoes and redoes a delete, bringing the dive back under its id', async () => {
    const [first, second] = await dives();
    const { undone } = await expectReversible('deleteDive', () => host.deleteDive(second.id));
    expect(undone.entry.divesBefore - undone.entry.divesAfter).toBe(1);
    expect((await host.getDive(second.id)).id).toBe(second.id);
    expect((await host.getDive(first.id)).id).toBe(first.id);
  });

  it('keeps every id across an undo, and the cached list still matches', async () => {
    const list = await dives();
    await host.updateDive(list[0].id, { notes: 'x' });
    await host.undo();
    expect(await dives()).toEqual(list);
    await host.redo();
    expect((await dives()).map((dive) => dive.id)).toEqual(list.map((dive) => dive.id));
  });

  it('undoes and redoes saving, adding and deleting a site', async () => {
    const uuid = await host.upsertDiveSite({ name: 'Test Hole', latUdeg: 1000000, lonUdeg: 2000000 });
    let state = await host.getHistoryState();
    expect(state.undo).toMatchObject({ kind: 'upsertDiveSite', isNew: true, siteName: 'Test Hole' });
    await host.undo();
    expect((await host.listDiveSites()).some((site) => site.name === 'Test Hole')).toBe(false);
    await host.redo();
    expect((await host.listDiveSites()).find((site) => site.uuid === uuid)?.name).toBe('Test Hole');

    await expectReversible('upsertDiveSite', () => host.upsertDiveSite({ uuid, name: 'Other Hole' }));
    state = await host.getHistoryState();
    expect(state.redo).toMatchObject({ isNew: false, siteName: 'Other Hole' });
    await host.redo();

    await expectReversible('deleteDiveSite', () => host.deleteDiveSite(uuid));
    expect((await host.getHistoryState()).redo).toMatchObject({ siteName: 'Other Hole', siteDives: 0 });
  });

  it('gives a deleted site back to its dives', async () => {
    const dive = (await dives()).find((candidate) => candidate.siteUuid !== 0) as DiveSummary;
    const sites = await host.listDiveSites();
    const site = sites.find((candidate) => candidate.uuid === dive.siteUuid);
    await expectReversible('deleteDiveSite', () => host.deleteDiveSite(dive.siteUuid));
    expect((await host.getHistoryState()).redo?.siteDives).toBe(site?.diveCount);
    expect((await host.getDive(dive.id)).siteUuid).toBe(dive.siteUuid);
  });

  it('undoes and redoes the trip operations, keeping trip ids', async () => {
    const [a, b, c] = await dives();
    const tripBefore = a.tripId;
    const trip = await host.createTrip([a.id, b.id], 'Egypt');
    const created = await host.getHistoryState();
    expect(created.undo).toMatchObject({ kind: 'createTrip', diveCount: 2, tripLocation: 'Egypt' });

    await expectReversible('addDivesToTrip', () => host.addDivesToTrip([c.id], trip.id));
    expect((await host.getDive(a.id)).tripId).toBe(trip.id);
    await expectReversible('updateTrip', () => host.updateTrip(trip.id, { location: 'Oman', notes: 'n' }));
    await expectReversible('removeDivesFromTrip', () => host.removeDivesFromTrip([a.id, b.id]));
    expect((await host.listTrips()).find((candidate) => candidate.id === trip.id)?.location).toBe('Egypt');

    await host.undo();
    expect((await host.getDive(a.id)).tripId).toBe(tripBefore);
    expect(await host.listTrips()).not.toContainEqual(expect.objectContaining({ id: trip.id }));
    await host.redo();
    expect((await host.getDive(a.id)).tripId).toBe(trip.id);
  });

  it('undoes and redoes ungrouping', async () => {
    expect((await host.listTrips()).length).toBeGreaterThan(0);
    await expectReversible('ungroupDives', () => host.ungroupDives());
  });

  it('undoes and redoes a merge, with both dives back under their ids', async () => {
    // The sample with one dive moved within reach of the one before.
    const close = join(dir, 'close.ssrf');
    writeFileSync(
      close,
      readFileSync(LOG, 'utf8').replace("date='2011-12-02' time='12:00:00'", "date='2011-12-02' time='11:35:00'"),
    );
    await host.loadFromXML(close);
    const [pair] = await host.listMergePairs();
    expect(pair).toBeDefined();
    const before = await dives();
    const { undone } = await expectReversible('mergeDives', () => host.mergeDives([pair.earlierId, pair.laterId]));
    expect(undone.entry.divesAfter).toBe(before.length - 1);
    expect(await dives()).toEqual(before);
  });

  it('undoes and redoes an import, labelled with its count', async () => {
    await host.loadFromXML(fixture('test10.xml'));
    const count = (await dives()).length;
    const { undone } = await expectReversible('importFile', () => host.importFile(fixture('test25.xml')));
    expect(undone.entry.divesBefore).toBe(count);
    expect(undone.entry.divesAfter).toBeGreaterThan(count);
    expect(await dives()).toHaveLength(count);
  });

  it('undoes and redoes saving a plan', async () => {
    const input: PlanInput = {
      when: 1800000000,
      cylinders: [{ o2Permille: 210, hePermille: 0, sizeMl: 12000, pressureMbar: 200000 }],
      segments: [{ depthMm: 20000, durationSec: 1200, cylinder: 0 }],
    };
    const before = await dives();
    const { undone } = await expectReversible('savePlan', () => host.savePlan(input));
    expect(undone.entry.divesAfter).toBe(before.length + 1);
    expect(await dives()).toEqual(before);
  });

  it('records a change it was never told about, under a general kind', async () => {
    // `historyKind` stands in for a method added later: nothing lists it.
    const [dive] = await dives();
    await host.call('updateDive', { id: dive.id, patch: { notes: 'x' }, historyKind: 'somethingNew' });
    expect((await host.getHistoryState()).undo?.kind).toBe('somethingNew');
  });

  it('leaves no entry for a change that changes nothing, or a call that failed', async () => {
    const [dive] = await dives();
    await host.updateDive(dive.id, { notes: (await host.getDive(dive.id)).notes });
    await expect(host.deleteDive(99999999)).rejects.toThrow();
    await expect(host.call('noSuchMethod')).rejects.toThrow();
    expect((await host.getHistoryState()).canUndo).toBe(false);
  });

  it('clears redo when something new happens after an undo', async () => {
    const [a, b] = await dives();
    await host.updateDive(a.id, { notes: 'one' });
    await host.updateDive(a.id, { notes: 'two' });
    await host.undo();
    expect((await host.getHistoryState()).canRedo).toBe(true);
    await host.updateDive(b.id, { notes: 'three' });
    const state = await host.getHistoryState();
    expect(state).toMatchObject({ canRedo: false, redo: null, undoDepth: 2 });
    await expect(host.redo()).rejects.toThrow('nothing to redo');
  });

  it('walks a whole chain back and forth', async () => {
    const [a, b] = await dives();
    const states = [await saved()];
    await host.updateDive(a.id, { notes: 'one' });
    states.push(await saved());
    await host.deleteDive(b.id);
    states.push(await saved());
    await host.upsertDiveSite({ name: 'Chain' });
    states.push(await saved());

    await host.undo();
    expect(await saved()).toBe(states[2]);
    await host.undo();
    expect(await saved()).toBe(states[1]);
    await host.undo();
    expect(await saved()).toBe(states[0]);
    await host.redo();
    await host.redo();
    await host.redo();
    expect(await saved()).toBe(states[3]);
  });

  it('caps its depth, dropping the oldest', async () => {
    const [dive] = await dives();
    for (let i = 0; i < 55; i += 1) {
      await host.updateDive(dive.id, { notes: `note ${i}` });
    }
    let state = await host.getHistoryState();
    expect(state.undoDepth).toBe(50);
    for (let i = 0; i < 50; i += 1) {
      await host.undo();
    }
    state = await host.getHistoryState();
    expect(state).toMatchObject({ canUndo: false, redoDepth: 50 });
    // Back at the state after the fifth edit: the first five are gone.
    expect((await host.getDive(dive.id)).notes).toBe('note 4');
  });

  it('forgets on load, on clear and when told, including after a failed load', async () => {
    const [dive] = await dives();
    await host.updateDive(dive.id, { notes: 'x' });
    await host.loadFromXML(LOG);
    expect(await host.getHistoryState()).toMatchObject({ canUndo: false, lastAction: 'clear' });
    await expect(host.undo()).rejects.toThrow('nothing to undo');

    const [again] = await dives();
    await host.updateDive(again.id, { notes: 'x' });
    await host.clearHistory();
    expect(await host.getHistoryState()).toMatchObject({ canUndo: false, canRedo: false });

    await host.updateDive(again.id, { notes: 'y' });
    await expect(host.loadFromXML(join(dir, 'missing.ssrf'))).rejects.toThrow();
    expect((await host.getHistoryState()).canUndo).toBe(false);
  });

  it('holds reads to not changing what is saved', async () => {
    const [dive] = await dives();
    const before = await saved();
    await host.getDive(dive.id);
    await host.getProfile(dive.id);
    await host.getStatistics();
    await host.listTrips();
    await host.listDiveSites();
    await host.listMergePairs();
    await host.exportDiveCSV(dive.id, join(dir, 'x.csv'), { format: 'profile' });
    expect(await saved()).toBe(before);
    expect((await host.getHistoryState()).canUndo).toBe(false);
  });

  it('writes the undone state as the logbook, in a file that loads', async () => {
    const before = await saved();
    const [dive] = await dives();
    await host.deleteDive(dive.id);
    await host.undo();
    const path = join(dir, 'logbook.ssrf');
    await host.saveToXML(path);
    expect(readFileSync(path, 'utf8')).toBe(before);
    expect(statSync(`${path}.tmp`, { throwIfNoEntry: false })).toBeUndefined();
    await host.loadFromXML(path);
    expect(await saved()).toBe(before);
  });

  // The host build compares every shortcut the history takes with a full serialization,
  // and fails the call if they differ (verify() in cpp/bindings/history.cpp).
  it('writes only the edited dive anew, wherever it stands and whatever it holds', async () => {
    const files = readdirSync(DIVES_DIR).filter((name) => /\.(xml|ssrf)$/i.test(name));
    // What the text of a state is cut at, and where a dive ends in it.
    const notes = "</dive>\n<dive number='1'>\n<trip date='x'>\n<site uuid='1'/>\n</divelog>";
    for (const name of files) {
      try {
        await host.loadFromXML(fixture(name));
      } catch {
        continue;
      }
      const list = await dives();
      if (list.length === 0) continue;
      const ends = [...new Set([list[0], list[list.length >> 1], list[list.length - 1]])];
      for (const { id } of ends) await host.updateDive(id, { notes, rating: 3 });
      const text = await saved();
      const path = join(dir, 'spliced.ssrf');
      writeFileSync(path, text);
      await host.loadFromXML(path);
      expect((await dives()).length, name).toBe(list.length);
      const edited = (await dives()).filter((dive) => dive.rating === 3).map((dive) => dive.id);
      for (const id of edited.slice(0, 1)) expect((await host.getDive(id)).notes).toBe(notes);
    }
  });

  it('keeps up when edits of every kind follow each other', async () => {
    const list = await dives();
    const path = join(dir, 'mixed.ssrf');
    await host.updateDive(list[0].id, { number: 9001 });
    const trip = await host.createTrip([list[1].id, list[2].id], 'Splice');
    await host.updateDive(list[2].id, { notes: 'last of its trip' });
    await host.saveToXML(path);
    await host.updateDive(list[1].id, { when: list[list.length - 1].when + 86400 });
    await host.updateDive(list[1].id, { notes: 'after it moved' });
    await host.deleteDive(list[2].id);
    await host.updateDives([
      { id: list[1].id, patch: { rating: 1 } },
      { id: list[3].id, patch: { rating: 2 } },
    ]);
    await host.undo();
    await host.updateDive(list[3].id, { notes: 'after an undo' });
    await host.updateTrip(trip.id, { notes: 'and the trip' });
    await host.updateDive(list[1].id, { siteUuid: 0 });
    await host.saveToXML(path);
    const text = readFileSync(path, 'utf8');
    for (const part of ['after it moved', 'after an undo', 'and the trip', "number='9001'"])
      expect(text).toContain(part);
    expect(text).not.toContain('last of its trip');
  });

  it('gives back the very file, for every logbook in the corpus', async () => {
    const files = readdirSync(DIVES_DIR).filter((name) => /\.(xml|ssrf)$/i.test(name));
    let checked = 0;
    for (const name of files) {
      try {
        await host.loadFromXML(fixture(name));
      } catch {
        continue;
      }
      const list = await dives();
      if (list.length === 0) {
        continue;
      }
      const before = await saved();
      const target = list[Math.floor(list.length / 2)];
      await host.deleteDive(target.id);
      const after = await saved();
      expect((await host.undo()).idsKept, name).toBe(true);
      expect(await saved(), name).toBe(before);
      expect((await dives()).map((dive) => dive.id), name).toEqual(list.map((dive) => dive.id));
      await host.redo();
      expect(await saved(), name).toBe(after);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(50);
  });

  // A read the undo history does not know as one still answers right, but writes the whole
  // log out as text each time: a second per call on a large one. Fresh from a load the
  // history holds nothing, so any text it holds after a read is that mistake.
  it('takes no state of the log for a read', async () => {
    const source = readFileSync(join(__dirname, '../modules/ssrf-core/src/api.ts'), 'utf8');
    const reads = [
      ...new Set([...source.matchAll(/\bcall\(\s*'(\w+)'/g)].map((match) => match[1])),
    ];
    expect(reads).toContain('surfaceGf');
    expect(reads.length).toBeGreaterThan(30);
    for (const method of reads) {
      // What a call answers is not the point, and most want arguments: a refusal goes
      // through the history all the same.
      await host.call(method).catch(() => undefined);
      expect((await host.getHistoryState()).bytes, method).toBe(0);
    }
  });

  // The host build checks each undo against a parse of the whole log, so running them is
  // the test (verify_swap() in cpp/bindings/history.cpp).
  it('puts single dives of every kind of log back as a whole parse would', async () => {
    const names = readdirSync(DIVES_DIR).filter((name) => /\.(xml|ssrf|db|SDE|uddf)$/.test(name));
    let steps = 0;
    for (const name of names) {
      await host.clear();
      if (!(await host.importFile(join(DIVES_DIR, name)).catch(() => undefined))) continue;
      const list = (await dives()).slice(0, 4);
      if (list.length === 0) continue;
      await host.clearHistory();
      const before = await saved();
      for (const { id, when } of list) {
        await host.updateDive(id, { notes: 'changed', rating: 2 });
        // Some samples have dives without a date, which no edit can keep.
        if (when > 86_400) await host.updateDive(id, { when: when + 60 });
      }
      await host.deleteDive(list[0].id);
      const after = await saved();
      const { undoDepth } = await host.getHistoryState();
      for (let i = 0; i < undoDepth; i += 1) {
        expect((await host.undo()).idsKept, name).toBe(true);
      }
      expect(await saved(), name).toBe(before);
      for (let i = 0; i < undoDepth; i += 1) {
        expect((await host.redo()).idsKept, name).toBe(true);
      }
      expect(await saved(), name).toBe(after);
      steps += undoDepth;
    }
    expect(steps).toBeGreaterThan(100);
  });

  it('shares what states have in common, on a large log', async () => {
    const size = statSync(REPO_LOG).size;
    await host.loadFromXML(REPO_LOG);
    const list = await dives();
    for (let i = 0; i < 50; i += 1) {
      await host.updateDive(list[i].id, { notes: `edit ${i}` });
    }
    const state = await host.getHistoryState();
    expect(state.undoDepth).toBe(50);
    // Fifty full copies would be 340 MB.
    expect(state.bytes).toBeLessThan(size * 2);
    const before = await saved();
    const undone = await host.undo();
    expect(undone.idsKept).toBe(true);
    await host.redo();
    expect(await saved()).toBe(before);
    await host.loadFromXML(LOG);
    expect((await host.getHistoryState()).bytes).toBe(0);
  });
});
