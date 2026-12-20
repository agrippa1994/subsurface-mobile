// AI-generated (Claude)
import { it, expect } from 'vitest';
import type { DiveSummary } from '@/models';
import { usage } from './equipment';
import { snapshot } from '@/lib/portable';
import { applyConfiguration, indexGear } from './gear';

const id = '12345678-1234-4123-a123-123456789abc';
const item = {
  id,
  name: 'Wing',
  price: '100',
  interval: '1',
  services: [{ date: '2026-01-02', cost: '20', notes: '' }],
};
it('tracks use after template changes and excludes plans and invalid dives', () => {
  const template = { id, name: 'Travel', itemIds: [id] };
  const tags = applyConfiguration(['reef'], template);
  template.itemIds = [];
  const dive = { id: 1, tags, when: Date.parse('2026-01-03') / 1000, durationSec: 900 } as DiveSummary;
  const dives = [
    dive,
    { ...dive, id: 2, planned: true },
    { ...dive, id: 3, invalid: true },
    { ...dive, id: 4, when: dive.when - 172800, tags: ['gear:' + id.toUpperCase()] },
    { ...dive, id: 5, tags: applyConfiguration([], template) },
  ];
  expect(usage(item, indexGear(dives))).toMatchObject({
    seconds: 1800,
    since: 1,
    costPerDive: 60,
    due: true,
    linked: [dive, dives[3]],
  });
  expect(usage({ ...item, due: '2026-01-03' }, new Map(), '2026-01-03').due).toBe(true);
  expect(usage({ id, name: 'Free' }, new Map()).costPerDive).toBeNull();
});
it('rejects invalid dates, undeclared media and negative prices', () => {
  for (const patch of [
    { purchase: '2026-02-30' },
    { files: ['attachments/equipment/a.jpg'] },
    { price: '-5' },
  ])
    expect(() => snapshot(id, new Uint8Array([1]), [{ ...item, ...patch }])).toThrow();
});
