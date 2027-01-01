// AI-generated (Claude)
// Port of cpp/shim/filterpreset.cpp and filterconstraint.cpp, and of core/filterpresettable.cpp.
//
// The filter presets of the desktop. The app filters by itself and has no use for them, but
// they are part of the file and have to come out of it as they went in. So a constraint is kept
// as the strings the writer puts, which are not always those that were read: a token nobody
// knows is replaced by the default, and a value is written as the desktop understood it.

import { reportError } from './errors';
import type { FilterConstraint, FilterPreset } from './model';
import { compareStrings, lowerBound } from './numeric';
import { atoi } from './strtod';
import { formatDatetime, parseDatetime } from './time';

type Kind = 'timestamps' | 'numbers' | 'strings' | 'choices';

// Numbers and times come with a range mode, texts with a string mode.
const TIMESTAMPS = ['date', 'date_time'];
const STRINGS = [
  'tags',
  'people',
  'location',
  'weight_type',
  'cylinder_type',
  'suit',
  'notes',
  'dive_computer',
];
const CHOICES = ['day_of_week', 'dive_mode'];
/** Numbers as far as the value goes, but without a range mode. */
const FLAGS = ['logged', 'planned'];
const NUMBERS = [
  'time_of_day',
  'year',
  'rating',
  'wavesize',
  'current',
  'visibility',
  'surge',
  'chill',
  'depth',
  'duration',
  'weight',
  'water_temp',
  'air_temp',
  'water_density',
  'sac',
  'cylinder_size',
  'cylinder_n2',
  'cylinder_o2',
  'cylinder_he',
];

const KINDS = new Map<string, Kind>([
  ...TIMESTAMPS.map((type): [string, Kind] => [type, 'timestamps']),
  ...STRINGS.map((type): [string, Kind] => [type, 'strings']),
  ...CHOICES.map((type): [string, Kind] => [type, 'choices']),
  ...[...NUMBERS, ...FLAGS].map((type): [string, Kind] => [type, 'numbers']),
]);

const STRING_MODES = ['starts_with', 'substring', 'exact'];
const RANGE_MODES = ['equal', 'less', 'greater', 'range'];

const hasStringMode = (type: string): boolean => KINDS.get(type) === 'strings';
const hasRangeMode = (type: string): boolean => TIMESTAMPS.includes(type) || NUMBERS.includes(type);

function known(token: string, tokens: readonly string[], fallback: string, what: string): string {
  if (tokens.includes(token)) return token;
  reportError(`unknown filter constraint ${what}: ${token}`);
  return fallback;
}

/** `strtoull()`, whose number has all of 64 bits. */
function parseBits(text: string): string {
  const match = /^\s*([+-]?)(\d+)/.exec(text);
  if (!match) return '0';
  const limit = (1n << 64n) - 1n;
  const value = BigInt(match[2]);
  if (value > limit) return String(limit);
  return String(match[1] === '-' ? BigInt.asUintN(64, -value) : value);
}

function normalizeData(kind: Kind, data: string): string {
  if (kind === 'strings') return data;
  if (kind === 'choices') return parseBits(data);
  const [from, to = ''] = data.split(',');
  return kind === 'timestamps'
    ? `${formatDatetime(parseDatetime(from))},${formatDatetime(parseDatetime(to))}`
    : `${atoi(from)},${atoi(to)}`;
}

/** `stringMode` and `rangeMode` are empty where the type has none. */
export function addConstraint(
  preset: FilterPreset,
  typeIn: string,
  stringMode: string,
  rangeMode: string,
  negate: boolean,
  data: string,
): void {
  const type = known(typeIn, [...KINDS.keys()], 'date', 'type');
  const constraint: FilterConstraint = {
    type,
    stringMode: hasStringMode(type) ? known(stringMode, STRING_MODES, 'exact', 'string mode') : '',
    rangeMode: hasRangeMode(type) ? known(rangeMode, RANGE_MODES, 'equal', 'range mode') : '',
    negate,
    data: normalizeData(KINDS.get(type)!, data),
  };
  preset.constraints.push(constraint);
}

export const makeFilterPreset = (): FilterPreset => ({
  name: '',
  fulltext: '',
  fulltextMode: 'substring',
  constraints: [],
});

export function setFulltext(preset: FilterPreset, fulltext: string, mode: string): void {
  preset.fulltext = fulltext;
  preset.fulltextMode = mode === 'substring' || mode === 'startswith' ? mode : 'exact';
}

/** `filter_preset_table::add()`: by name, and with a number behind a name that is taken. */
export function addFilterPreset(presets: FilterPreset[], preset: FilterPreset): void {
  let name = preset.name;
  for (let count = 2; presets.some((other) => other.name === name); count += 1) {
    name = `${preset.name}#${count}`;
  }
  const index = lowerBound(presets, (other) => compareStrings(other.name, name));
  presets.splice(index, 0, { ...preset, name, constraints: [...preset.constraints] });
}
