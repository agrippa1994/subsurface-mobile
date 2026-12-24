// AI-generated (Claude)
// A dive site for the unit tests, with whatever the test is about.
import type { DiveSite } from '../../src/models';

export function site(overrides: Partial<DiveSite> = {}): DiveSite {
  return {
    uuid: 1,
    name: 'Blue Hole',
    latUdeg: 47_376_900,
    lonUdeg: 8_541_700,
    hasGps: true,
    description: 'Wall',
    notes: '',
    diveCount: 3,
    taxonomy: [],
    ...overrides,
  };
}
