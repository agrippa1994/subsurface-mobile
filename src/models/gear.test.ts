// AI-generated (Claude)
import { describe, expect, it } from 'vitest';
import {
  applyConfiguration,
  gearIds,
  planAssignment,
  resolveDefaults,
  retag,
  splitTags,
} from './gear';

const a = '12345678-1234-4123-a123-123456789aaa';
const b = '12345678-1234-4123-a123-123456789bbb';
const unknown = '12345678-1234-4123-a123-123456789ccc';

describe('gear references', () => {
  it('treats references case-insensitively and keeps ordinary tags apart', () => {
    const tags = ['reef', 'gear:' + a.toUpperCase(), 'gear:' + a, 'gear:legacy'];
    expect(splitTags(tags)).toEqual({ ordinary: ['reef', 'gear:legacy'], gear: [a] });
  });

  it('collapses a duplicate legacy reference so one removal clears the item', () => {
    const tags = ['gear:' + a.toUpperCase(), 'night', 'gear:' + a];
    expect(retag(tags, [a], 'remove')).toEqual(['night']);
    expect(retag(tags, [], 'add')).toEqual(['gear:' + a.toUpperCase(), 'night']);
  });

  it('adds without rewriting tags that stay', () => {
    expect(retag(['reef', 'gear:' + unknown], [b], 'add')).toEqual([
      'reef',
      'gear:' + unknown,
      'gear:' + b,
    ]);
    expect(retag(['reef', 'gear:' + b], [b.toUpperCase()], 'add')).toBeNull();
  });

  it('replaces only known items and preserves unresolved references', () => {
    const known = new Set([a, b]);
    expect(retag(['gear:' + a, 'gear:' + unknown, 'deep'], [b], 'replace', known)).toEqual([
      'gear:' + unknown,
      'deep',
      'gear:' + b,
    ]);
  });

  it('copies configurations as individual references unaffected by later changes', () => {
    const config = { itemIds: [a, b] };
    const first = applyConfiguration(['gear:' + a], config);
    config.itemIds = [];
    expect(gearIds(first)).toEqual([a, b]);
    expect(applyConfiguration(first, { itemIds: [b, a] })).toEqual(first);
  });

  it('plans patches for changed dives only', () => {
    const dives = [
      { id: 1, tags: ['gear:' + a] },
      { id: 2, tags: ['reef'] },
    ];
    expect(planAssignment(dives, [a], 'add')).toEqual([
      { id: 2, patch: { tags: ['reef', 'gear:' + a] } },
    ]);
  });
});

describe('defaults', () => {
  it('settles agreeing values and reports conflicts instead of picking one', () => {
    const items = [
      { id: a, name: 'Suit', suit: '7mm', weight: '6 kg' },
      { id: b, name: 'Drysuit', suit: 'Drysuit', cylinder: '12l' },
      { id: unknown, name: 'Same', weight: '6 kg' },
    ];
    expect(resolveDefaults(items)).toEqual({
      values: { weight: '6 kg', cylinder: '12l' },
      conflicts: ['suit'],
    });
  });
});

describe('labels', () => {
  it('names every stored field and status in both languages', async () => {
    const { attributes, statuses } = await import('@/models/inventory');
    const en = (await import('@/i18n/locales/en/gear')).default;
    const de = (await import('@/i18n/locales/de/gear')).default;
    for (const bundle of [en, de]) {
      expect(Object.keys(bundle.field).sort()).toEqual([...attributes].sort());
      expect(Object.keys(bundle.status).sort()).toEqual([...statuses].sort());
    }
  });
});
