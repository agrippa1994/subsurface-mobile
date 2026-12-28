// AI-generated (Claude)
import { describe, expect, it } from 'vitest';

import { inGerman } from '../../tests/harness/german';
import type { NitroxPlan } from './index';
import {
  formatNdl,
  nitroxFigures,
  NITROX_DEFAULTS,
  NITROX_DEPTH,
  ndlComparison,
  nitroxWarning,
  planInput,
  PO2_OPTIONS,
} from './nitrox';
import { formatDepthLimit, IMPERIAL_UNITS, METRIC_UNITS } from './units';

const PLAN: NitroxPlan = {
  modMm: 33273,
  contingencyModMm: 39458,
  airModMm: 56263,
  bestMixPermille: 490,
  ambientMbar: 2832,
  po2Mbar: 906,
  ndlMin: 102,
  airNdlMin: 58,
};

describe('nitrox inputs', () => {
  it('builds the binding arguments in core units', () => {
    expect(planInput(NITROX_DEFAULTS, { gfLow: 30, gfHigh: 75 })).toEqual({
      depthMm: 18000,
      o2Permille: 320,
      maxPo2Mbar: 1400,
      salinity: 10300,
      gfLow: 30,
      gfHigh: 75,
    });
    expect(
      planInput({ ...NITROX_DEFAULTS, water: 'fresh' }, { gfLow: 30, gfHigh: 75 }).salinity,
    ).toBe(10000);
  });

  it('round-trips the depth through the displayed unit and clamps it', () => {
    expect(NITROX_DEPTH.value(NITROX_DEPTH.raw(18, METRIC_UNITS), METRIC_UNITS)).toBe(18);
    expect(NITROX_DEPTH.value(NITROX_DEPTH.raw(60, IMPERIAL_UNITS), IMPERIAL_UNITS)).toBe(60);
    expect(NITROX_DEPTH.value(18000, IMPERIAL_UNITS)).toBe(60);
    expect(NITROX_DEPTH.raw(1, METRIC_UNITS)).toBe(3000);
    expect(NITROX_DEPTH.raw(500, IMPERIAL_UNITS)).toBe(NITROX_DEPTH.raw(320, IMPERIAL_UNITS));
  });
});

describe('nitrox presentation', () => {
  it('rounds the MOD down, never up', () => {
    expect(formatDepthLimit(33999, METRIC_UNITS, 'down')).toBe('33 m');
    expect(formatDepthLimit(33273, IMPERIAL_UNITS, 'down')).toBe('109 ft');
  });

  it('says when the NDL is open-ended', () => {
    expect(formatNdl(null)).toBe('Over 300 min');
    expect(formatNdl(14)).toBe('14 min');
  });

  it('compares the NDL with air', () => {
    expect(ndlComparison(PLAN)).toBe('44 min longer than on air (+76%)');
    expect(ndlComparison({ ...PLAN, ndlMin: 58 })).toBe('Same as on air');
    expect(ndlComparison({ ...PLAN, ndlMin: null })).toBe('More than 242 min longer than on air');
    expect(ndlComparison({ ...PLAN, ndlMin: null, airNdlMin: null })).toBe(
      'Neither gas reaches a limit within 300 min',
    );
  });

  it('warns past the working and the contingency MOD', () => {
    expect(nitroxWarning(NITROX_DEFAULTS, PLAN)).toBeNull();
    expect(nitroxWarning({ ...NITROX_DEFAULTS, depthMm: 35000 }, PLAN)?.level).toBe('caution');
    expect(nitroxWarning({ ...NITROX_DEFAULTS, depthMm: 40000 }, PLAN)?.level).toBe('danger');
  });

  it('lists the reply in the units of the screen', () => {
    const metric = nitroxFigures(NITROX_DEFAULTS, PLAN, METRIC_UNITS);
    expect(metric.limits).toEqual([
      { label: 'MOD at 1.40 bar', value: '33 m' },
      { label: 'MOD at 1.60 bar', value: '39 m' },
      { label: 'pO2 at 18 m', value: '0.91 bar' },
      { label: 'Best mix for 18 m', value: 'EAN49' },
    ]);
    expect(metric.ndls).toEqual([
      { label: 'EAN32', value: '102 min' },
      { label: 'Air', value: '58 min' },
    ]);
    const imperial = nitroxFigures(NITROX_DEFAULTS, PLAN, IMPERIAL_UNITS);
    expect(imperial.limits[0].value).toBe('109 ft');
    expect(imperial.limitsNote).toContain('whole foot');
  });

  it('writes every pO2 alike in German', () => {
    const { limits } = inGerman(() => nitroxFigures(NITROX_DEFAULTS, PLAN, METRIC_UNITS));
    expect(limits.map(({ label }) => label)).toEqual([
      'MOD bei 1,40 bar',
      'MOD bei 1,60 bar',
      'pO2 auf 18 m',
      'Bestes Gemisch für 18 m',
    ]);
    expect(limits[2].value).toBe('0,91 bar');
    // Looked up when shown: the options are made before the language is known.
    expect(inGerman(() => PO2_OPTIONS.map(({ label }) => label))).toContain('1,4');
    expect(PO2_OPTIONS.map(({ label }) => label)).toContain('1.4');
  });
});
