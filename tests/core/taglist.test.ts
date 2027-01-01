// AI-generated (Claude)
// subsurface/tests/testtaglist.cpp

import { expect, it } from 'vitest';

import type { TagList } from '../../modules/ssrf-core/src/core/model';
import {
  taglistAddTag,
  taglistCleanup,
  taglistGetTagstring,
  taglistMerge,
} from '../../modules/ssrf-core/src/core/tag';

function tags(...names: string[]): TagList {
  const list: TagList = [];
  for (const name of names) taglistAddTag(list, name);
  return list;
}

it.each([
  { name: 'testGetTagstringNoTags', list: tags(), text: '' },
  { name: 'testGetTagstringSingleTag', list: tags('A new tag'), text: 'A new tag' },
  {
    name: 'testGetTagstringMultipleTags',
    list: tags('A new tag', 'A new tag 1', 'A new tag 2', 'A new tag 3', 'A new tag 4'),
    text: 'A new tag, A new tag 1, A new tag 2, A new tag 3, A new tag 4',
  },
  {
    name: 'testGetTagstringWithAnEmptyTag',
    list: tags('A new tag', 'A new tag 1', ''),
    text: 'A new tag, A new tag 1',
  },
  { name: 'testGetTagstringEmptyTagOnly', list: tags(''), text: '' },
])('$name', ({ list, text }) => {
  expect(taglistGetTagstring(list)).toBe(text);
});

it('testMergeTags', () => {
  const first = tags(
    'A new tag',
    'A new tag 6',
    'A new tag 1',
    'A new tag 2',
    '',
    'A new tag 2',
    'A new tag 3',
    'A new tag',
  );
  const second = tags('', 'A new tag 1', 'A new tag 4', 'A new tag 2', 'A new tag 5');
  expect(taglistGetTagstring(taglistMerge(first, second))).toBe(
    'A new tag, A new tag 1, A new tag 2, A new tag 3, A new tag 4, A new tag 5, A new tag 6',
  );
});

it('cleans up a list in place', () => {
  const list = ['wreck', '', 'boat', 'wreck'];
  taglistCleanup(list);
  expect(list).toEqual(['boat', 'wreck']);
});
