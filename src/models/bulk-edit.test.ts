// AI-generated (Claude)
import { expect, it } from 'vitest';
import { summary } from '../../tests/harness/dive-summary';
import { buildDiveSearchIndex, searchDives } from './dive-list';
import { availableTags, filteredIds, toggleGear, planBulk, toDiveEdit } from './bulk-edit';
const id = '12345678-1234-4123-a123-123456789aaa';
const dives = Array.from({ length: 5000 }, (_, i) =>
  summary({
    id: i + 1,
    number: i + 1,
    when: 10000 + i,
    buddy: String(i),
    tags: ['reef', 'gear:' + id],
    mediaCount: 2,
  }),
);
it('preserves mixed values, photos and reserved tags and distinguishes clearing', () => {
  const selected = dives.slice(1, 3);
  expect(planBulk(dives, selected, {}).map((r) => r.patch)).toEqual([{}, {}]);
  expect(planBulk(dives, selected, { buddy: '', add: 'night', remove: 'reef' })[0].patch).toEqual({
    buddy: '',
    addTags: ['night'],
    removeTags: ['reef'],
  });
  expect(
    planBulk(dives, selected, { gear: { revision: '1', actions: { [id]: 'remove' } } })[1].patch,
  ).toEqual({
    removeGear: [id],
  });
  expect(() => planBulk(dives, selected, { remove: 'gear:' + id })).toThrow('reserved');
});
it('checks filtered-out numbers, invalid offsets and stale ids', () => {
  const selected = dives.slice(2, 5);
  expect(() => planBulk(dives, selected, { first: '1' })).toThrow('collision');
  expect(() => planBulk(dives, selected, { minutes: '1.2' })).toThrow('minutes');
  expect(() => planBulk(dives.slice(4), selected, {})).toThrow('stale');
});
it('orders large selections chronologically and shifts each original time', () => {
  const result = planBulk(dives, [...dives].reverse(), { minutes: '-60', first: '10' });
  expect(result[0].patch).toEqual({ when: 6400, number: 10 });
  expect(result[4999].patch).toEqual({ when: 11399, number: 5009 });
});

it('normalizes completed suggestions and only clears names explicitly', () => {
  const selected = dives.slice(0, 2);
  const rows = planBulk(selected, selected, { buddy: 'Amy, Max, amy, ', diveguide: 'Sam, ' });
  expect(rows.map((row) => row.patch)).toEqual(
    Array(2).fill({ buddy: 'Amy, Max', diveguide: 'Sam' }),
  );
  expect(planBulk(selected, selected, { buddy: ', ' })[0].patch).toEqual({});
  expect(planBulk(selected, selected, { buddy: '' })[0].patch).toEqual({ buddy: '' });
});

it('matches ordinary tags without case, keeps original spelling and excludes reserved tags', () => {
  const mixed = [{ ...dives[0], tags: ['Reef', 'REEF', 'gear:' + id, 'Other'] }];
  expect(planBulk(mixed, mixed, { remove: 'reef', add: 'Other, NIGHT, night' })[0].patch).toEqual({
    removeTags: ['Reef', 'REEF'],
    addTags: ['NIGHT'],
  });
  expect(availableTags(['Reef', 'Other'], { remove: 'reef' })).toEqual(['Other']);
  expect(() => planBulk(mixed, mixed, { remove: 'reef', add: 'Reef' })).toThrow('conflict');
});

it('ties configuration choices to one revision and discards stale choices on reselection', () => {
  const first = toggleGear(undefined, 'A', [id, 'extra']);
  expect(toggleGear(first, 'B', [id])).toEqual({ revision: 'B', actions: { [id]: 'add' } });
  expect(toggleGear(toggleGear(first, 'A', [id, 'extra']), 'A', [id, 'extra'])).toBeUndefined();
});

it('selects only the filtered rows and preserves their ids when the filter changes', () => {
  const all = dives.slice(0, 3).map((d, i) => ({ ...d, buddy: i === 2 ? 'Lake' : 'Reef' }));
  const index = buildDiveSearchIndex(all);
  const selected = filteredIds(searchDives(index, 'Reef'));
  const matches = filteredIds(searchDives(index, ''));
  expect(matches.size).toBe(3);
  expect(
    planBulk(
      all,
      all.filter((d) => selected.has(d.id)),
      { rating: 4 },
    ).map((r) => r.id),
  ).toEqual([1, 2]);
});

it('turns what comes and goes into the whole tag list, leaving other references alone', () => {
  const unknown = 'gear:12345678-1234-4123-a123-123456789BBB';
  const before = { ...dives[0], tags: ['Reef', 'REEF', 'gear:' + id.toUpperCase(), unknown] };
  const edit = (patch: Parameters<typeof toDiveEdit>[0]['patch']) =>
    toDiveEdit({ id: 1, before, patch });
  expect(edit({ rating: 3 })).toEqual({ id: 1, before, patch: { rating: 3 } });
  expect(edit({ removeTags: ['Reef'], addTags: ['Night'], removeGear: [id] }).patch).toEqual({
    tags: ['REEF', unknown, 'Night'],
  });
  expect(edit({ addGear: ['extra'], buddy: 'Sam' }).patch).toEqual({
    buddy: 'Sam',
    tags: [...before.tags, 'gear:extra'],
  });
});
