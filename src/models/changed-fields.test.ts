// AI-generated (Claude)
import { expect, it } from 'vitest';

import { changedFields } from './changed-fields';

it('names what is other than before, and nothing else', () => {
  const before = { name: 'Reef', notes: '', rating: 3 };
  expect(changedFields(before, { ...before })).toEqual({});
  expect(changedFields(before, { ...before, notes: 'deep', rating: 0 })).toEqual({
    notes: 'deep',
    rating: 0,
  });
});
