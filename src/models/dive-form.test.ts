// AI-generated (Claude)
import { describe, expect, it } from 'vitest';

import { diveFormProblem, newDiveFormValues, newDiveInput } from './dive-form';
import { METRIC_UNITS } from './units';

const NOW = 1772359200;
const NEW = { profileEditable: true, allowFuture: false, now: NOW };

describe('a new dive', () => {
  const blank = newDiveFormValues(NOW, METRIC_UNITS, null);

  it('opens with the date and nothing else, and wants a depth and a duration', () => {
    expect(blank).toMatchObject({ when: NOW, durationText: '', maxDepthText: '', tagText: '' });
    expect(diveFormProblem(blank, METRIC_UNITS, NEW)).toBe('fields');
  });

  it('is sent as the fields that were filled in', () => {
    const filled = { ...blank, durationText: '45', maxDepthText: '24', buddy: 'Anna,Ben' };
    expect(diveFormProblem(filled, METRIC_UNITS, NEW)).toBeNull();
    expect(newDiveInput(filled, METRIC_UNITS)).toEqual({
      when: NOW,
      durationSec: 2700,
      maxDepthMm: 24000,
      buddy: 'Anna, Ben',
    });
  });
});
