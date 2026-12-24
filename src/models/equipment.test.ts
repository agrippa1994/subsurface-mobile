// AI-generated (Claude)
import { it, expect } from 'vitest';
import type { DiveSummary } from '@/models';
import { diveEquipmentCosts, localDay, usage } from './equipment';
import { snapshot } from '@/models/book-format';
import { applyConfiguration, indexGear } from './gear';
import { inZone } from '../../tests/harness/zone';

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
  const dive = {
    id: 1,
    tags,
    when: Date.parse('2026-01-03') / 1000,
    durationSec: 900,
  } as DiveSummary;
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

it.each([
  ['2026-01-01T23:30:00Z', 'Europe/Vienna', '2026-01-02'],
  ['2026-01-02T03:30:00Z', 'America/New_York', '2026-01-01'],
  ['2026-03-29T00:59:59Z', 'Europe/Vienna', '2026-03-29'],
  ['2026-03-29T01:00:00Z', 'Europe/Vienna', '2026-03-29'],
] as const)('uses the device calendar day at %s in %s', (instant, zone, expected) => {
  expect(inZone(zone, () => localDay(new Date(instant)))).toBe(expected);
});

it('groups per-dive costs by normalized currency and retains missing equipment in order', () => {
  const ids = ['wing', 'mask', 'missing', 'fins', 'boots', 'hood'];
  const items = [
    { ...item, id: 'wing', currency: ' eur ' },
    { id: 'mask', name: 'Mask', price: '10', currency: 'EUR' },
    { id: 'fins', name: 'Fins', price: '25', currency: 'usd' },
    { id: 'boots', name: 'Boots', price: '8', currency: ' ' },
    { id: 'hood', name: 'Hood', price: '4', currency: ' £ ' },
  ];
  const dive = { when: 1700000000, durationSec: 900 } as DiveSummary;
  const index = new Map(ids.map((key) => [key, key === 'wing' ? [dive, dive] : [dive]]));
  const { rows, totals } = diveEquipmentCosts(ids, items, index);
  expect(rows.map((row) => row.id)).toEqual(ids);
  expect(rows.map((row) => row.cost)).toEqual([60, 10, null, 25, 8, 4]);
  expect(rows[2].item).toBeUndefined();
  expect(Object.fromEntries(totals)).toEqual({ EUR: 70, USD: 25, '': 8, '£': 4 });
});

it('distinguishes explicit zero prices and service costs from missing costs and usage', () => {
  const index = new Map([[id, [{ when: 1700000000, durationSec: 900 } as DiveSummary]]]);
  const free = { id, name: 'Gift', price: '0', currency: 'eur' };
  const blank = { ...free, price: '' };
  const service = { date: '2026-01-02', cost: '0.00', notes: '' };
  expect(usage(free, index).costPerDive).toBe(0);
  expect(usage({ ...blank, services: [service] }, index).costPerDive).toBe(0);
  expect(usage({ ...blank, services: [{ ...service, cost: '' }] }, index).costPerDive).toBeNull();
  expect(usage(free, new Map()).costPerDive).toBeNull();
  expect(diveEquipmentCosts([id], [free], index).totals.get('EUR')).toBe(0);
  expect(diveEquipmentCosts([id], [blank], index).totals.size).toBe(0);
});
