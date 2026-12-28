// AI-generated (Claude)
import { expect, it } from 'vitest';

import { inGerman } from '../../tests/harness/german';
import { unitStepper } from './unit-stepper';
import { IMPERIAL_UNITS, METRIC_UNITS } from './units';

const depth = unitStepper('depth', {
  m: { min: 3, max: 100, step: 1 },
  ft: { min: 10, max: 320, step: 5 },
});

it('shows a round step in the unit chosen, and goes back to the core\'s', () => {
  expect(depth.value(18000, IMPERIAL_UNITS)).toBe(60);
  expect(depth.raw(60, IMPERIAL_UNITS)).toBe(18288);
  expect(depth.format(depth.value(18000, METRIC_UNITS), METRIC_UNITS)).toBe('18 m');
});

it('stays inside the range', () => {
  expect(depth.raw(1, METRIC_UNITS)).toBe(3000);
  expect(depth.raw(500, IMPERIAL_UNITS)).toBe(depth.raw(320, IMPERIAL_UNITS));
});

it('collects no dust from steps that are no whole number', () => {
  const sac = unitStepper(
    'volume',
    { l: { min: 1, max: 85, step: 1 }, cuft: { min: 0.1, max: 3, step: 0.05 } },
    { per: '/min' },
  );
  expect(sac.value(20000, IMPERIAL_UNITS)).toBe(0.7);
  expect(sac.format(0.7, IMPERIAL_UNITS)).toBe('0.70 cuft/min');
  expect(inGerman(() => sac.format(0.7, IMPERIAL_UNITS))).toBe('0,70 cuft/min');
  expect(sac.format(sac.value(20000, METRIC_UNITS), METRIC_UNITS)).toBe('20 l/min');
});

it('shows a figure as it is when told to', () => {
  const ranges = { bar: { min: 50, max: 300, step: 10 }, psi: { min: 500, max: 4500, step: 100 } };
  expect(unitStepper('pressure', ranges).value(232000, METRIC_UNITS)).toBe(230);
  expect(unitStepper('pressure', ranges, { exact: true }).value(232000, METRIC_UNITS)).toBe(232);
});
