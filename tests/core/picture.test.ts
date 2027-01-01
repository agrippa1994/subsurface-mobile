// AI-generated (Claude)
// subsurface/tests/testpicture.cpp. Left out of addPicture(): reading the time and place out
// of image files, and finding files that were moved. The app does these itself.

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

import { DiveLog } from '../../modules/ssrf-core/src/core/model';
import { parseXmlBuffer } from '../../modules/ssrf-core/src/core/parse-xml';
import { addPicture, getPictureIdx } from '../../modules/ssrf-core/src/core/picture';
import { runSteps } from '../../modules/ssrf-core/src/core/steps';
import { createLocation } from '../../modules/ssrf-core/src/core/units';
import { fixture } from '../harness/fixtures';

it('addPicture', () => {
  const log = new DiveLog();
  const text = readFileSync(fixture('test44.xml'), 'utf8');
  expect(runSteps(parseXmlBuffer(text, 'test44.xml', log))).toBe(0);
  const { pictures } = log.dives[0];
  expect(pictures).toHaveLength(0);

  const location = createLocation(47.9345, 11.3345);
  addPicture(pictures, { filename: 'data_after_EOI.jpg', offset: 1321, location });
  addPicture(pictures, { filename: 'wreck.jpg', offset: 1261, location });
  addPicture(pictures, { filename: 'a.jpg', offset: 1321, location });
  expect(pictures.map((picture) => picture.filename)).toEqual([
    'wreck.jpg',
    'a.jpg',
    'data_after_EOI.jpg',
  ]);
  expect(getPictureIdx(pictures, 'a.jpg')).toBe(1);
  expect(getPictureIdx(pictures, 'b.jpg')).toBe(-1);
});
