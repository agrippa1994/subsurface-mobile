// AI-generated (Claude)
// save-xml.ts and what it takes back in: the parts of the file that the files of upstream's
// tests do not have. Those are in parse.test.ts.

import { beforeEach, describe, expect, it } from 'vitest';

import {
  createDeviceNode,
  createFingerprintNodeFromHex,
} from '../../modules/ssrf-core/src/core/device';
import { takeErrors } from '../../modules/ssrf-core/src/core/errors';
import {
  DiveLog,
  DiveSite,
  state,
  TaxonomyCategory,
  TaxonomyOrigin,
} from '../../modules/ssrf-core/src/core/model';
import { SampleField } from '../../modules/ssrf-core/src/core/parse';
import { parseXmlBuffer } from '../../modules/ssrf-core/src/core/parse-xml';
import { SampleTable } from '../../modules/ssrf-core/src/core/samples';
import {
  saveDivesBuffer,
  saveOneDive,
  saveOneDiveSite,
} from '../../modules/ssrf-core/src/core/save-xml';
import { runSteps } from '../../modules/ssrf-core/src/core/steps';

function parse(text: string, log = new DiveLog()): DiveLog {
  expect(runSteps(parseXmlBuffer(text, 'test', log))).toBe(0);
  return log;
}
const save = (log: DiveLog): string => saveDivesBuffer(log, false, false).join('');

/** A log of one dive with this in it. */
const logOf = (inDive: string, attributes = ''): string =>
  `<divelog program='subsurface' version='3'>\n<dives>\n` +
  `<dive number='1' ${attributes} date='2020-01-02' time='03:04:05' duration='10:00 min'>\n` +
  `${inDive}</dive>\n</dives>\n</divelog>\n`;

beforeEach(() => {
  state.fingerprints = [];
  takeErrors();
});

describe('the settings of a log', () => {
  it('has the named devices, the fingerprints and the autogroup', () => {
    const log = new DiveLog();
    createDeviceNode(log.devices, 'B', '2', 'mine');
    createDeviceNode(log.devices, 'A', '1', 'A');
    createFingerprintNodeFromHex(state.fingerprints, 0xabc, 1, '0aFF', 2, 3);
    log.autogroup = true;
    const text = save(log);
    expect(text).toBe(
      "<divelog program='subsurface' version='3'>\n<settings>\n" +
        "<divecomputerid model='B' deviceid='37924bda' serial='2' nickname='mine'/>\n" +
        "<fingerprint model='00000abc' serial='00000001' deviceid='00000002' " +
        "diveid='00000003' data='0aff'/>\n" +
        "  <autogroup state='1' />\n</settings>\n<divesites>\n</divesites>\n<dives>\n" +
        '</dives>\n</divelog>\n',
    );
    state.fingerprints = [];
    expect(save(parse(text))).toBe(text);
  });
});

describe('filter presets', () => {
  const presets =
    "<filterpresets>\n <filterpreset name='deep &amp; cold'>\n" +
    "  <fulltext mode='startswith'>lake</fulltext>\n" +
    "  <constraint type='depth' range_mode='greater'>30000,0</constraint>\n" +
    "  <constraint type='tags' string_mode='exact' negate='1'>boat,ice</constraint>\n" +
    "  <constraint type='date' range_mode='range'>2020-01-01 00:00:00,</constraint>\n" +
    "  <constraint type='dive_mode'>18446744073709551615</constraint>\n" +
    "  <constraint type='planned'>0,0</constraint>\n" +
    ' </filterpreset>\n</filterpresets>\n';
  const text = `<divelog program='subsurface' version='3'>\n<dives>\n${presets}</dives>\n</divelog>`;

  it('come out as they went in', () => {
    expect(save(parse(text))).toContain(`<dives>\n${presets}</dives>`);
  });

  it('get a number behind a name that is taken', () => {
    const log = parse(text);
    parse(text, log);
    expect(log.filterPresets.map(({ name }) => name)).toEqual(['deep & cold', 'deep & cold#2']);
  });

  it('get the default for what nobody knows', () => {
    const log = parse(text.replace("'depth'", "'moon'").replace("'exact'", "'nearly'"));
    expect(save(log)).toContain(
      "<constraint type='date' range_mode='greater'>1970-01-01 08:20:00,",
    );
    expect(save(log)).toContain("<constraint type='tags' string_mode='exact' negate='1'>");
    expect(takeErrors()).toEqual([
      'unknown filter constraint type: moon',
      'unknown filter constraint string mode: nearly',
    ]);
  });
});

describe('a dive', () => {
  it('gives every field of a sample back, when it changes', () => {
    const samples = [
      "  <sample time='0:00 min' depth='0.0 m' />",
      "  <sample time='0:10 min' depth='1.5 m' temp='20.0 C' pressure0='200.0 bar' " +
        "ndl='99:00 min' tts='1:05 min' rbt='30:00 min' in_deco='1' stoptime='3:00 min' " +
        "stopdepth='6.0 m' cns='3%' sensor1='0.7 bar' sensor2='0.71 bar' sensor3='0.72 bar' " +
        "sensor4='0.73 bar' sensor5='0.74 bar' sensor6='0.75 bar' dc_supplied_ppo2='0.76 bar' " +
        "po2='1.3 bar' heartbeat='80' bearing='359' />",
      "  <sample time='0:20 min' depth='1.5 m' pressure0='199.5 bar' ndl='0:00 min' " +
        "in_deco='0' stoptime='0:00 min' stopdepth='0.0 m' cns='0%' po2='0.0 bar' />",
      "  <sample time='0:30 min' depth='0.0 m' temp='19.95 C' />",
    ].join('\n');
    const text = logOf(
      `  <cylinder size='12.0 l' />\n  <divecomputer model='X'>\n${samples}\n  </divecomputer>\n`,
    );
    expect(save(parse(text))).toContain(`\n${samples}\n  </divecomputer>\n`);
  });

  it('keeps what quotes and blanks are in a text', () => {
    const text = logOf(
      '  <buddy>A &amp; "B" \'C\'</buddy>\n  <notes>one\n\n two &lt;3&gt;</notes>\n',
    );
    const log = parse(text);
    expect(log.dives[0].notes).toBe('one\n\n two <3>');
    expect(save(log)).toContain(
      '<buddy>A &amp; "B" \'C\'</buddy>\n  <notes>one\n\n two &lt;3&gt;</notes>',
    );
  });

  it('reads the tags with their odd commas', () => {
    const log = parse(logOf('', "tags='wreck , ,boat,a\\,b,'"));
    expect(log.dives[0].tags).toEqual(['b', 'boat', 'wreck ']);
  });

  it('has its letters blanked out if asked to', () => {
    const [dive] = parse(logOf('  <notes>Über 30m</notes>\n')).dives;
    expect(saveOneDive(dive, true)).toContain('<notes>Üxxx 30x</notes>');
  });

  it('reads pictures, with a time before the dive', () => {
    const picture = "  <picture filename='a.jpg' offset='-1:05 min' gps='1.500000 -2.250000'/>\n";
    expect(save(parse(logOf(picture)))).toContain(picture);
  });

  it('without a date, site or samples is none', () => {
    expect(parse("<divelog><dives><dive number='1'></dive></dives></divelog>").dives).toEqual([]);
  });

  it('leaves out what belongs to a dive but is outside of one', () => {
    const log = parse("<divelog><trip><cylinder size='1'/><event/><sample/></trip></divelog>");
    expect(log.dives).toEqual([]);
    expect(log.trips).toHaveLength(1);
  });
});

describe('a dive site', () => {
  it('is written with its taxonomy and a uuid of eight places', () => {
    const site = Object.assign(new DiveSite(), {
      uuid: 0x1f,
      name: "Diver's",
      notes: 'deep',
      location: { lat: -500000, lon: 7 },
      taxonomy: [
        { category: TaxonomyCategory.COUNTRY, value: 'Malta', origin: TaxonomyOrigin.GEOMANUAL },
        { category: TaxonomyCategory.OCEAN, value: '', origin: TaxonomyOrigin.GEOCODED },
      ],
    });
    const text =
      "<site uuid='      1f' name='Diver&apos;s' gps='-0.500000 0.000007'>\n" +
      '  <notes>deep </notes>\n' +
      "  <geo cat='2' origin='2' value='Malta'/>\n</site>\n";
    expect(saveOneDiveSite(site)).toBe(text);
    const log = parse(`<divelog><divesites>${text}</divesites></divelog>`);
    expect(saveOneDiveSite(log.sites[0])).toBe(text);
  });
});

describe('a file that is not well formed', () => {
  const broken = logOf('')
    .replace('</dives>', '')
    .replace('<dives>', "<divesites><site uuid='1' name='S'/></divesites><dives>");

  it('leaves nothing behind in an empty log', () => {
    const log = new DiveLog();
    expect(runSteps(parseXmlBuffer(broken, 'broken.ssrf', log))).toBe(-1);
    expect(log).toEqual(new DiveLog());
    expect(takeErrors()).toEqual(["Failed to parse 'broken.ssrf'"]);
  });

  it('nor in one with dives', () => {
    const log = parse(
      "<divelog><divesites><site uuid='1' name='T'/></divesites><dives>" +
        "<dive number='7' divesiteid='1' date='2020-01-01'/></dives></divelog>",
    );
    const before = save(log);
    expect(runSteps(parseXmlBuffer(broken, 'broken.ssrf', log))).toBe(-1);
    expect(save(log)).toBe(before);
  });
});

describe('SampleField', () => {
  it('has the order of the columns', () => {
    const table = new SampleTable();
    const named: [SampleField, unknown][] = [
      [SampleField.TIME, table.time],
      [SampleField.STOPTIME, table.stoptime],
      [SampleField.NDL, table.ndl],
      [SampleField.TTS, table.tts],
      [SampleField.RBT, table.rbt],
      [SampleField.DEPTH, table.depth],
      [SampleField.STOPDEPTH, table.stopdepth],
      [SampleField.TEMPERATURE, table.temperature],
      [SampleField.SETPOINT, table.setpoint],
      [SampleField.BEARING, table.bearing],
      [SampleField.CNS, table.cns],
      [SampleField.HEARTBEAT, table.heartbeat],
      [SampleField.SAC, table.sac],
      [SampleField.IN_DECO, table.inDeco],
      [SampleField.MANUALLY_ENTERED, table.manuallyEntered],
      [SampleField.PRESSURE, table.pressure[0]],
      [SampleField.SENSOR, table.sensor[0]],
      [SampleField.O2SENSOR, table.o2sensor[0]],
    ];
    for (const [field, column] of named) expect(table.all.indexOf(column as never)).toBe(field);
  });
});
