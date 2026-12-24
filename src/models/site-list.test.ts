// AI-generated (Claude)
import { describe, expect, it } from 'vitest';

import { site } from '../../tests/harness/dive-site';
import { sortSitesByName, toSiteRow } from './site-list';

describe('rows', () => {
  it('renders a site with a position', () => {
    expect(toSiteRow(site())).toEqual({
      uuid: 1,
      title: 'Blue Hole',
      subtitle: '47.3769N 8.5417E',
      countText: '3 dives',
      hasGps: true,
    });
  });

  it('names the unnamed and admits to having no position', () => {
    const row = toSiteRow(site({ name: '', hasGps: false, diveCount: 1 }));
    expect(row.title).toBe('Unnamed site');
    expect(row.subtitle).toBe('No position');
    expect(row.countText).toBe('1 dive');
  });

  it('sorts by name', () => {
    const sorted = sortSitesByName([site({ uuid: 2, name: 'Zoo' }), site({ uuid: 1, name: 'Arch' })]);
    expect(sorted.map((s) => s.name)).toEqual(['Arch', 'Zoo']);
  });
});
