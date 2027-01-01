// AI-generated (Claude)
// Downloading dives, through everything but the radio: api/download.ts with the native side
// of the app in a process (tests/harness/dc-host.ts), which has a simulated Deep Six Excursion
// behind the Bluetooth driver. It speaks the real protocol, so these downloads run
// dc/ble-stream.cpp and libdivecomputer's device and parser backends for real. What this cannot
// cover is the platform driver and any real dive computer.
//
// The scenarios of tests/dive-computer-download.test.ts, without what needs the whole API
// (undo). Race-check the native side with build-dc-host.sh --tsan and DC_HOST_BINARY.

import * as fs from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  bleScanStart,
  bleScanStatus,
  bleScanStop,
  dcDownloadAccept,
  dcDownloadCancel,
  dcDownloadDiscard,
  dcDownloadStart,
  dcDownloadStatus,
  dcListComputers,
  setDcDriver,
  setDownloadDirectory,
  subscribeDownloadEvents,
  type DcDriver,
} from '../../modules/ssrf-core/src/core/api/download';
import { addImportedDives, ImportFlags } from '../../modules/ssrf-core/src/core/divelog';
import { reportError, takeErrors } from '../../modules/ssrf-core/src/core/errors';
import { setCoreFiles } from '../../modules/ssrf-core/src/core/host';
import { Dive, DiveLog, state } from '../../modules/ssrf-core/src/core/model';
import { prefs } from '../../modules/ssrf-core/src/core/prefs';
import { saveDivesBuffer } from '../../modules/ssrf-core/src/core/save-xml';
import type { CoreEvent, DownloadOptions, DownloadStatus } from '../../src/models';
import { DcHost, type SimOptions } from '../harness/dc-host';
import { nodeFiles } from '../harness/node-files';
import { tempDir } from '../harness/fixtures';

const EXCURSION: DownloadOptions = {
  vendor: 'Deep Six',
  product: 'Excursion',
  address: 'sim-excursion',
  btName: 'EXCURSION',
};

const THREE_DIVES: NonNullable<SimOptions['dives']> = [
  { day: 1, depthM: 18, minutes: 40 },
  { day: 2, depthM: 25, minutes: 30 },
  { day: 3, depthM: 12, minutes: 50 },
];

let host: DcHost;
let dataDir: string;

beforeEach(() => {
  state.log = new DiveLog();
  state.fingerprints = [];
  prefs.defaultCylinder = '';
  takeErrors();
  dataDir = tempDir('dc-');
  setDownloadDirectory(dataDir);
  setCoreFiles(nodeFiles);
  host = new DcHost();
  setDcDriver(host);
  host.configureSim({ dives: THREE_DIVES });
});

afterEach(async () => {
  await host.close();
  expect(host.diagnostics).not.toMatch(/Sanitizer/);
});

async function waitForEnd(): Promise<DownloadStatus> {
  await vi.waitFor(() => expect(dcDownloadStatus().state).not.toBe('running'), {
    timeout: 20_000,
    interval: 5,
  });
  return dcDownloadStatus();
}

function download(options: Partial<DownloadOptions> = {}): Promise<DownloadStatus> {
  dcDownloadStart({ ...EXCURSION, ...options });
  return waitForEnd();
}

/** As accept_download() of api/import.ts does it. */
const accept = (indices: number[]): void =>
  dcDownloadAccept({ indices }, (log) =>
    addImportedDives(state.log, log, ImportFlags.PREFER_IMPORTED | ImportFlags.IS_DOWNLOADED),
  );

const metres = (mm: number): number => Math.round(mm / 1000);
const depths = (status: DownloadStatus): number[] => status.dives.map((d) => metres(d.maxDepthMm));
const saved = (): string => saveDivesBuffer(state.log, false, false).join('');

describe('the dive computer list', () => {
  it('offers what has BLE, and not the FIT pseudo-device', () => {
    const vendors = dcListComputers();
    const names = vendors.map((v) => v.vendor);
    expect(names).toEqual([...names].sort());
    expect(names).toContain('Shearwater');
    expect(names).not.toContain('FIT');
    const shearwater = vendors.find((v) => v.vendor === 'Shearwater');
    expect(shearwater?.products).toContain('Perdix 2');
    expect(shearwater?.products).toEqual([...(shearwater?.products ?? [])].sort());
    // Serial only.
    expect(shearwater?.products).not.toContain('Predator');
  });
});

describe('telling a dive computer by its Bluetooth name', () => {
  it.each([
    ['Perdix 2 1234', 'Shearwater', 'Perdix 2'],
    ['Petrel', 'Shearwater', 'Petrel 2'],
    ['EON Steel', 'Suunto', 'EON Steel'],
    ['OSTC4-12345', 'Heinrichs Weikamp', 'OSTC 4'],
    ['FQ123456', 'Aqualung', 'i770R'],
    ['2_abcd', 'Cressi', 'Goa'],
    // Not in upstream's table, found through libdivecomputer's own filters.
    ['EXCURSION', 'Deep Six', 'Excursion'],
  ])('%s is a %s %s', (name, vendor, product) => {
    expect(host.call('detect', { name })).toEqual({ vendor, product });
  });

  it.each(['Headphones', 'ZZ123456', '77_abcd', ''])('%s is not a dive computer', (name) => {
    expect(host.call('detect', { name })).toBeNull();
  });
});

describe('choosing the serial service', () => {
  const serial = [
    { uuid: 'aa', props: 2 }, // write
    { uuid: 'ab', props: 8 }, // notify
  ];
  const pick = (uuids: string[]): unknown =>
    host.call('sim.selectService', {
      services: uuids.map((uuid) => ({ uuid, characteristics: serial })),
    });

  it('prefers a known service by the order of the table', () => {
    // A Cressi also exposes a Nordic UART, and only the first one is right.
    const nordic = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
    const cressi = '6e400001-b5a3-f393-e0a9-e50e24dc10b8';
    expect(pick([nordic, cressi])).toBe(cressi);
  });

  it('matches a short uuid and ignores case', () => {
    expect(pick(['aaaaaaaa-0000-4000-8000-000000000000', 'FEFB'])).toBe(
      '0000fefb-0000-1000-8000-00805f9b34fb',
    );
  });

  it('skips standard services and firmware update services', () => {
    const vendor = 'aaaaaaaa-0000-4000-8000-000000000000';
    expect(pick(['180A', '00001530-1212-EFDE-1523-785FEABCD123', vendor])).toBe(vendor);
  });

  it('finds nothing where there is no serial port', () => {
    expect(pick(['180A', '180F'])).toBeNull();
  });
});

describe('scanning', () => {
  it('reports the devices with what they turned out to be', async () => {
    const events: CoreEvent[] = [];
    const unsubscribe = subscribeDownloadEvents((event) => events.push(event));
    bleScanStart({ knownAddresses: ['sim-bonded'] });
    expect(bleScanStatus()).toMatchObject({ available: true, scanning: true });
    await vi.waitFor(() => expect(events).toHaveLength(4));
    bleScanStop();
    unsubscribe();

    const scan = bleScanStatus();
    expect(scan.adapter).toBe('on');
    expect(scan.scanning).toBe(false);
    const excursion = {
      address: 'sim-excursion',
      name: 'EXCURSION',
      rssi: -50,
      vendor: 'Deep Six',
      product: 'Excursion',
    };
    expect(scan.devices).toContainEqual(excursion);
    expect(scan.devices.find((d) => d.address === 'sim-headphones')?.vendor).toBeNull();
    // Stopped advertising once bonded, and still on offer.
    expect(scan.devices.find((d) => d.address === 'sim-bonded')).toBeDefined();
    expect(events[0]).toEqual({ type: 'ble', adapter: 'on' });
    expect(events[1]).toEqual({ type: 'ble', device: excursion });
  });
});

describe('a download', () => {
  it('produces reviewable dives and leaves the logbook alone', async () => {
    const status = await download();
    expect(status.state).toBe('finished');
    expect(status.error).toBe('');
    expect(status.errors).toEqual([]);
    expect(status.diveCount).toBe(3);
    expect(status.serial).toBe(12345);
    expect(status.fraction).toBe(1);
    expect(depths(status).sort()).toEqual([12, 18, 25]);
    expect(state.log.dives).toEqual([]);

    const sim = host.simStatus();
    expect(sim.protocolErrors).toEqual([]);
    expect(sim.subscribed).toBe(true);
    expect(sim.connected).toBe(false);
  });

  it('tells how it goes, and ends with the end', async () => {
    const events: CoreEvent[] = [];
    const unsubscribe = subscribeDownloadEvents((event) => events.push(event));
    await download();
    unsubscribe();
    expect(events[0]).toEqual({ type: 'download', state: 'running', text: '', fraction: 0 });
    expect(events.at(-1)).toMatchObject({ type: 'download', state: 'finished', fraction: 1 });
    const texts = events.flatMap((e) => (e.type === 'download' ? [e.text] : []));
    expect([...new Set(texts)]).toEqual([
      '',
      'Connecting to BLE device sim-excursion',
      'Connecting ...',
      'Starting import ...',
      'model=Excursion firmware=13633 serial=12345',
      'Dive 1: 2026-01-03 10:00',
      'Dive 2: 2026-01-02 10:00',
      'Dive 3: 2026-01-01 10:00',
      'Import complete',
    ]);
    const fractions = events.flatMap((e) => (e.type === 'download' ? [e.fraction] : []));
    expect(fractions).toEqual([...fractions].sort((a, b) => a - b));
  });

  it('merges only the selected dives', async () => {
    const status = await download();
    accept([depths(status).indexOf(25)]);
    expect(state.log.dives).toHaveLength(1);
    const [dive] = state.log.dives;
    expect(metres(dive.maxdepth)).toBe(25);
    expect(dive.dcs[0].model).toBe('Deep Six Excursion');
    expect(dive.dcs[0].samples.length).toBeGreaterThan(100);
    expect(dcDownloadStatus().state).toBe('idle');
  });

  it('refuses a selection that is not in the session', async () => {
    await download();
    expect(() => accept([99])).toThrow(/index 99/);
    expect(() => accept([0.5])).toThrow(/must hold dive indices/);
    expect(() => dcDownloadAccept({}, () => {})).toThrow(/missing required argument 'indices'/);
    // Nothing was lost by asking.
    accept([0, 1, 2]);
    expect(state.log.dives).toHaveLength(3);
  });

  it('discarding leaves nothing behind', async () => {
    await download();
    dcDownloadDiscard();
    expect(state.log.dives).toEqual([]);
    expect(dcDownloadStatus().diveCount).toBe(0);
  });

  it('saves what the computer sent last, though the dives were declined', async () => {
    expect(saved()).not.toContain('<fingerprint ');
    await download();
    dcDownloadDiscard();
    expect(saved()).toContain('<fingerprint ');
  });

  it('refuses to start a second one', async () => {
    host.configureSim({ responseDelayMs: 20 });
    dcDownloadStart(EXCURSION);
    expect(() => dcDownloadStart(EXCURSION)).toThrow(/already running/);
    // The native side on its own account, for the JavaScript after a reload.
    expect(() => host.call('downloadStart', { id: 1, ...EXCURSION })).toThrow(/already running/);
    expect(() => accept([])).toThrow(/still running/);
    expect(() => dcDownloadDiscard()).toThrow(/still running/);
    dcDownloadCancel();
    await waitForEnd();
  });

  it('refuses a product it cannot reach', () => {
    const start = (options: object) => () => dcDownloadStart({ ...EXCURSION, ...options });
    expect(start({ vendor: 'Shearwater', product: 'Predator' })).toThrow(/Bluetooth LE/);
    expect(start({ product: 'No Such Thing' })).toThrow(/unknown dive computer/);
    expect(start({ address: '' })).toThrow(/missing required argument 'address'/);
    expect(dcDownloadStatus().state).toBe('idle');
  });

  it('sets the clock only when asked', async () => {
    await download();
    expect(host.simStatus().timeSets).toBe(0);
    dcDownloadDiscard();
    await download({ syncTime: true });
    // The date and the time.
    expect(host.simStatus().timeSets).toBe(2);
  });

  it('writes a log to send along with a bug report', async () => {
    const status = await download();
    const log = fs.readFileSync(status.logPath, 'utf8');
    expect(log).toContain('built with libdivecomputer');
    expect(log).toContain('using service aaaaaaaa-bbbb-4ccc-8ddd-000000000001');
  });
});

describe('incremental downloads', () => {
  it('only fetches what is new, in the same session', async () => {
    await download();
    accept([0, 1, 2]);
    host.configureSim({ dives: [...THREE_DIVES, { day: 4, depthM: 30, minutes: 25 }] });
    const before = host.simStatus().headersServed;
    const second = await download();
    expect(second.state).toBe('finished');
    expect(depths(second)).toEqual([30]);
    // The new dive and the one that matched the fingerprint, and no further.
    expect(host.simStatus().headersServed - before).toBe(2);
    accept([0]);
    expect(state.log.dives).toHaveLength(4);
  });

  it('finds nothing when nothing is new', async () => {
    await download();
    accept([0, 1, 2]);
    const second = await download();
    expect(second.state).toBe('finished');
    expect(second.text).toBe('No new dives downloaded from dive computer');
    expect(second.dives).toEqual([]);
  });

  it('stops at a dive of the logbook without a fingerprint too', async () => {
    await download();
    accept([1]);
    state.fingerprints = [];
    fs.rmSync(join(dataDir, 'fingerprints'), { recursive: true });
    const second = await download();
    expect(depths(second)).toEqual([12]);
    expect(second.state).toBe('finished');
  });

  it('knows of the last one by the file if the logbook does not', async () => {
    await download();
    accept([0, 1, 2]);
    state.fingerprints = [];
    const [name] = fs.readdirSync(join(dataDir, 'fingerprints'));
    expect(name).toMatch(/^[0-9a-f]{4,8}\.12345$/);
    const before = host.simStatus().headersServed;
    expect((await download()).dives).toEqual([]);
    expect(host.simStatus().headersServed - before).toBe(1);
  });

  it('works without a place for files', async () => {
    setDownloadDirectory('');
    const first = await download();
    expect(first.logPath).toBe('');
    expect(first.diveCount).toBe(3);
    accept([0, 1, 2]);
    expect((await download()).diveCount).toBe(0);
  });

  it('gets everything when forced', async () => {
    await download();
    accept([0, 1, 2]);
    expect((await download({ force: true })).diveCount).toBe(3);
    accept([0, 1, 2]);
    // Merged rather than added again.
    expect(state.log.dives).toHaveLength(3);
  });

  it('offers declined dives again', async () => {
    await download();
    dcDownloadDiscard();
    expect((await download()).diveCount).toBe(3);
  });
});

describe('when it goes wrong', () => {
  it('reports a failed connection, and a retry works', async () => {
    host.configureSim({ failConnect: true });
    const failed = await download();
    expect(failed.state).toBe('failed');
    expect(failed.error).toBe('Unable to open Deep Six Excursion (sim-excursion)');
    expect(failed.errors.join()).toMatch(/simulated connection failure/);

    host.configureSim({});
    const retried = await download();
    expect(retried.state).toBe('finished');
    expect(retried.errors).toEqual([]);
    expect(retried.diveCount).toBe(3);
  });

  it('keeps what came through before the link dropped', async () => {
    // Past the five info commands and the 1 + 8 packets of the newest dive.
    host.configureSim({ dropAfterWrites: 16 });
    const status = await download();
    expect(status.state).toBe('failed');
    expect(status.error).toBe('Dive data import error');
    expect(status.diveCount).toBeGreaterThan(0);
    expect(status.diveCount).toBeLessThan(3);
    expect(status.dives).toHaveLength(status.diveCount);
    expect(host.simStatus().connected).toBe(false);
  });

  it('gives up on a device that stops answering', async () => {
    host.configureSim({ silentAfterWrites: 3 });
    expect((await download()).state).toBe('failed');
    expect(host.simStatus().connected).toBe(false);
  }, 20_000);

  it('cancels promptly', async () => {
    host.configureSim({ silentAfterWrites: 3 });
    const start = Date.now();
    dcDownloadStart(EXCURSION);
    await new Promise((resolve) => setTimeout(resolve, 50));
    dcDownloadCancel();
    expect((await waitForEnd()).state).toBe('cancelled');
    // Far under the device's 3 second timeout: Cancel does not wait for it.
    expect(Date.now() - start).toBeLessThan(1500);
    expect(host.simStatus().connected).toBe(false);
  });

  it('can start over after a cancel', async () => {
    host.configureSim({ responseDelayMs: 5 });
    dcDownloadStart(EXCURSION);
    dcDownloadCancel();
    await waitForEnd();
    host.configureSim({});
    expect((await download()).state).toBe('finished');
  });

  it('keeps the errors of a call in the background apart', async () => {
    host.configureSim({ failConnect: true });
    dcDownloadStart(EXCURSION);
    reportError('of an import');
    const status = await waitForEnd();
    expect(status.errors.join()).not.toContain('of an import');
    expect(takeErrors()).toEqual(['of an import']);
  });
});

// Between the download's thread and this one there is a question and an answer.
describe('the wait for an answer', () => {
  /** Holds back every event of a dive until asked for it. */
  class SlowDriver implements DcDriver {
    private held: (() => void)[] = [];
    call = (method: string, args: object) => host.call(method, args);
    subscribe = (listener: (event: unknown) => void) =>
      host.subscribe((event) => {
        if ((event as { kind?: string }).kind === 'dive') this.held.push(() => listener(event));
        else listener(event);
      });
    async next(): Promise<() => void> {
      await vi.waitFor(() => expect(this.held).not.toHaveLength(0));
      return this.held.shift()!;
    }
  }

  it('survives an answer that takes its time', async () => {
    const driver = new SlowDriver();
    setDcDriver(driver);
    dcDownloadStart(EXCURSION);
    for (let i = 0; i < 3; i += 1) {
      const deliver = await driver.next();
      await new Promise((resolve) => setTimeout(resolve, 400));
      expect(dcDownloadStatus()).toMatchObject({ state: 'running', diveCount: i });
      deliver();
    }
    expect(await waitForEnd()).toMatchObject({ state: 'finished', diveCount: 3 });
  });

  it('ends with a cancel', async () => {
    const driver = new SlowDriver();
    setDcDriver(driver);
    dcDownloadStart(EXCURSION);
    (await driver.next())();
    await driver.next();
    const start = Date.now();
    dcDownloadCancel();
    const status = await waitForEnd();
    expect(Date.now() - start).toBeLessThan(1000);
    expect(status).toMatchObject({ state: 'cancelled', diveCount: 1 });
    expect(host.simStatus().connected).toBe(false);
  });

  it('answers a download nobody here started, so that it ends', async () => {
    const ends: unknown[] = [];
    host.subscribe((event) => {
      if ((event as { kind?: string }).kind === 'done') ends.push(event);
    });
    // As one from before a reload of the JavaScript.
    host.call('downloadStart', { id: 7, ...EXCURSION });
    await vi.waitFor(() => expect(ends).toHaveLength(1), { timeout: 5000 });
    expect(ends[0]).toMatchObject({ id: 7, state: 'finished' });
    expect(host.simStatus().headersServed).toBe(1);
    expect(dcDownloadStatus()).toMatchObject({ state: 'idle', diveCount: 0 });
  });

  it('takes no answer meant for another question', async () => {
    const driver = new SlowDriver();
    setDcDriver(driver);
    dcDownloadStart(EXCURSION);
    const deliver = await driver.next();
    host.call('downloadAnswer', { id: 1, question: 2, more: false });
    host.call('downloadAnswer', { id: 1, question: 99, more: false });
    expect(() => host.call('downloadAnswer', { id: 1, question: 2, more: 'yes' })).toThrow();
    deliver();
    (await driver.next())();
    (await driver.next())();
    expect((await waitForEnd()).diveCount).toBe(3);
  });
});

// The same dive recorded by a second dive computer is one dive with two computers.
describe('a logbook that already has the dive', () => {
  it('merges the download into it', async () => {
    const dive = new Dive();
    dive.when = dive.dcs[0].when = Date.UTC(2026, 0, 2, 10) / 1000;
    dive.dcs[0].duration = dive.duration = 1800;
    dive.dcs[0].maxdepth = dive.maxdepth = 25000;
    dive.dcs[0].model = 'Other Computer';
    dive.number = 7;
    dive.notes = 'from the other computer';
    state.log.dives.push(dive);
    const status = await download();
    accept(status.dives.map((d) => d.index));
    expect(state.log.dives).toHaveLength(3);
    const merged = state.log.dives.find((d) => d.number === 7);
    expect(merged?.notes).toBe('from the other computer');
    expect(merged?.dcs.map((dc) => dc.model)).toContain('Deep Six Excursion');
  });
});

describe('the file after a download', () => {
  // Written by the C++ core with the same dives, before it was replaced.
  it('is that of the C++ core, byte for byte', async () => {
    await download();
    accept([0, 1, 2]);
    const golden = join(__dirname, 'fixtures/download-excursion.ssrf');
    expect(saved()).toBe(fs.readFileSync(golden, 'utf8'));
  });
});
