// AI-generated (Claude)
// subsurface/tests/testrenumber.cpp: the numbers of imported dives.

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

import {
  addImportedDives,
  ImportFlags,
  processLoadedDives,
} from '../../modules/ssrf-core/src/core/divelog';
import { DiveLog, state } from '../../modules/ssrf-core/src/core/model';
import { parseXmlBuffer } from '../../modules/ssrf-core/src/core/parse-xml';
import { runSteps } from '../../modules/ssrf-core/src/core/steps';
import { fixture } from '../harness/fixtures';

const load = (name: string, log: DiveLog): DiveLog => {
  expect(runSteps(parseXmlBuffer(readFileSync(fixture(name), 'utf8'), name, log))).toBe(0);
  return log;
};

it('testMerge, testMergeAndAppend', () => {
  processLoadedDives(load('test47.xml', state.log));

  addImportedDives(state.log, load('test47b.xml', new DiveLog()), ImportFlags.MERGE_ALL_TRIPS);
  expect(state.log.dives).toHaveLength(1);

  addImportedDives(state.log, load('test47c.xml', new DiveLog()), ImportFlags.MERGE_ALL_TRIPS);
  expect(state.log.dives).toHaveLength(2);
  expect(state.log.dives[1].number).toBe(2);
});
