// AI-generated (Claude)
// subsurface/tests/testAirPressure.cpp

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

import { clearDiveFileData } from '../../modules/ssrf-core/src/core/divelist';
import { state } from '../../modules/ssrf-core/src/core/model';
import { parseXmlBuffer } from '../../modules/ssrf-core/src/core/parse-xml';
import { saveDivesBuffer } from '../../modules/ssrf-core/src/core/save-xml';
import { runSteps } from '../../modules/ssrf-core/src/core/steps';
import { altitudeToPressure } from '../../modules/ssrf-core/src/core/units';
import { fixture } from '../harness/fixtures';

const load = (text: string): void => {
  clearDiveFileData();
  expect(runSteps(parseXmlBuffer(text, 'test', state.log))).toBe(0);
};

it('testReadAirPressure', () => {
  load(readFileSync(fixture('TestAtmPress.xml'), 'utf8'));
  expect(state.log.dives.slice(0, 2).map((dive) => dive.surfacePressure)).toEqual([1012, 991]);
});

it('testConvertAltitudetoAirPressure', () => {
  expect(altitudeToPressure(1000000)).toBe(891);
  expect(altitudeToPressure(0)).toBe(1013);
});

it('testWriteReadBackAirPressure', () => {
  load(readFileSync(fixture('TestAtmPress.xml'), 'utf8'));
  state.log.dives[0].surfacePressure = 1111;
  load(saveDivesBuffer(state.log, false, false).join(''));
  expect(state.log.dives[0].surfacePressure).toBe(1111);
});
