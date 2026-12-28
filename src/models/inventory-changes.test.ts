// AI-generated (Claude)
import { describe, expect, it } from 'vitest';

import type { Configuration, Equipment } from './inventory';
import { sameConfiguration, sameItem } from './inventory-changes';

const wing: Equipment = {
  id: 'wing',
  name: 'Wing',
  category: 'BCD',
  services: [{ date: '2026-01-02', cost: '20', notes: '' }],
  files: ['attachments/equipment/a.jpg'],
};

describe('sameItem', () => {
  it('takes a change that was taken back for none', () => {
    expect(sameItem(wing, { ...wing })).toBe(true);
    expect(sameItem(wing, { ...wing, notes: '', due: '' })).toBe(true);
    expect(sameItem(wing, { ...wing, status: 'owned' })).toBe(true);
    expect(sameItem({ id: 'new', name: '' }, { id: 'new', name: '', services: [] })).toBe(true);
  });

  it.each([
    ['name', { name: 'Wings' }],
    ['an attribute', { price: '100' }],
    ['a cleared attribute', { category: '' }],
    ['status', { status: 'sold' }],
    ['a service', { services: [{ date: '2026-01-02', cost: '20', notes: 'Valve' }] }],
    ['no service', { services: [] }],
    ['a photo', { files: ['attachments/equipment/a.jpg', 'attachments/equipment/b.jpg'] }],
  ] satisfies [string, Partial<Equipment>][])('sees a change of %s', (_, patch) => {
    expect(sameItem(wing, { ...wing, ...patch })).toBe(false);
  });
});

describe('sameConfiguration', () => {
  const travel: Configuration = { id: 'travel', name: 'Travel', itemIds: ['wing', 'mask'] };

  it('takes an item that was taken out and put back for no change', () => {
    expect(sameConfiguration(travel, { ...travel, itemIds: ['mask', 'wing'] })).toBe(true);
  });

  it('sees another name and other items', () => {
    expect(sameConfiguration(travel, { ...travel, name: 'Home' })).toBe(false);
    expect(sameConfiguration(travel, { ...travel, itemIds: ['wing'] })).toBe(false);
    expect(sameConfiguration(travel, { ...travel, itemIds: ['wing', 'fins'] })).toBe(false);
  });
});
