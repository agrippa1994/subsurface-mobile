// AI-generated (Claude)
import { describe, expect, it } from 'vitest';

import { BLANK_BASICS } from './dive-basics';
import { BLANK_DIVE_DRAFT } from './dive-edit';
import {
  diveFormPatch,
  diveFormProblem,
  diveFormValues,
  newDiveFormValues,
  newDiveInput,
} from './dive-form';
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

describe('the tags', () => {
  const gear = 'gear:12345678-1234-4123-a123-123456789abc';
  const dive = {
    ...BLANK_DIVE_DRAFT,
    ...BLANK_BASICS,
    cylinders: [],
    weightsystems: [],
    tags: ['boat', gear, 'night'],
  };
  const opened = diveFormValues(dive, METRIC_UNITS);
  const patchOf = (tagText: string) => diveFormPatch(dive, { ...opened, tagText }, METRIC_UNITS);

  it('are typed as one text, without the equipment among them', () => {
    expect(opened.tagText).toBe('boat, night');
    expect(patchOf(opened.tagText)).toEqual({});
  });

  it('are the names in the text once it is saved', () => {
    expect(patchOf('boat,night , ')).toEqual({});
    expect(patchOf('boat, night, wreck')).toEqual({ tags: ['boat', 'night', 'wreck', gear] });
    expect(patchOf('')).toEqual({ tags: [gear] });
  });
});
