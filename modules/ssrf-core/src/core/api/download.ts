// AI-generated (Claude)
// Port of bindings/download.cpp: the session behind the dc* and ble* methods.
//
// The native side (dc/) opens the dive computer and runs libdivecomputer on a thread of its
// own. It reports by events, and waits for an answer where there is something to decide: where
// to start from, and after each dive whether to go on. Everything here runs on the JS thread.
//
// The dives go into a log of their own. Nothing reaches the logbook until the user has
// reviewed them and dcDownloadAccept merges what was chosen.

import type {
  BleAdapterState,
  BleDevice,
  BleScanStatus,
  CoreEvent,
  DiveComputerVendor,
  DownloadState,
  DownloadStatus,
} from '../../SsrfCore.types';
import { unregisterDiveFromDiveSite } from '../divesite';
import { fail, reportError, takeErrors } from '../errors';
import {
  addDownloadedDive,
  DeviceData,
  hexFromBytes,
  lookupFingerprint,
  saveFingerprint,
  type DcDive,
} from '../libdivecomputer';
import { DiveLog } from '../model';
import { getBool, getString, requireString, type Args } from './args';

/** The native side. `call` throws what it refuses; the methods are those of dc/call.h. */
export type DcDriver = {
  call(method: string, args: object): unknown;
  /** Returns how to stop listening. Events come later, never from within `call`. */
  subscribe(listener: (event: unknown) => void): () => void;
};

type DcEvent = { type: 'dc'; id: number } & (
  | { kind: 'progress'; fraction: number; text?: string }
  | { kind: 'error'; text: string }
  | {
      kind: 'devinfo';
      question: number;
      vendor: string;
      product: string;
      firmware: number;
      serial: number;
    }
  | ({ kind: 'dive'; question: number } & DcDive)
  | {
      kind: 'done';
      state: 'finished' | 'failed' | 'cancelled';
      error: string;
      fraction: number;
      connected: boolean;
    }
);
type BleEvent = { type: 'ble'; adapter?: BleAdapterState; device?: BleDevice };

/** One download, from its start until its dives are accepted or discarded. */
type Session = {
  id: number;
  state: DownloadState;
  text: string;
  fraction: number;
  error: string;
  errors: string[];
  /** What was picked. What the device says it is counts once the download is over. */
  vendor: string;
  product: string;
  address: string;
  logPath: string;
  data: DeviceData;
  emitted: { text: string; fraction: number };
};

const NOTHING: Record<string, never> = {};

const newSession = (): Session => ({
  id: 0,
  state: 'idle',
  text: '',
  fraction: 0,
  error: '',
  errors: [],
  vendor: '',
  product: '',
  address: '',
  logPath: '',
  data: new DeviceData('', '', {}),
  emitted: { text: '', fraction: -1 },
});

let driver: DcDriver | undefined;
let unsubscribe: (() => void) | undefined;
let directory = '';
let session = newSession();
const listeners = new Set<(event: CoreEvent) => void>();

/** Once, before any other call. */
export function setDcDriver(implementation: DcDriver): void {
  unsubscribe?.();
  driver = implementation;
  session = newSession();
  unsubscribe = implementation.subscribe((event) => onEvent(event as DcEvent | BleEvent));
}

/** Where the fingerprints and libdivecomputer's log go. */
export function setDownloadDirectory(path: string): void {
  directory = path;
}

/** Told of the progress of a download, and of what a scan finds. Returns how to stop. */
export function subscribeDownloadEvents(listener: (event: CoreEvent) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function native<T>(method: string, args: object = NOTHING): T {
  if (!driver) fail('Bluetooth is not available on this device');
  try {
    return driver.call(method, args) as T;
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

// --- Events ------------------------------------------------------------------------------

function emit(event: CoreEvent): void {
  for (const listener of [...listeners]) {
    try {
      listener(event);
    } catch (error) {
      // The screen's trouble, which must not cost the dive that is being read.
      setTimeout(() => {
        throw error;
      }, 0);
    }
  }
}

function emitState(): void {
  const { state, text, fraction } = session;
  session.emitted = { text, fraction };
  emit({ type: 'download', state, text, fraction });
}

function progress(text: string): void {
  session.text = text;
  const { emitted, fraction } = session;
  // A percent is plenty.
  if (text !== emitted.text || fraction >= emitted.fraction + 0.01) emitState();
}

function onEvent(event: DcEvent | BleEvent): void {
  if (event.type === 'ble') {
    emit(event);
    return;
  }
  if (event.id !== session.id || session.state !== 'running') {
    // Of a download this JavaScript did not start, e.g. from before a reload.
    if ('question' in event) {
      native('downloadAnswer', { id: event.id, question: event.question, more: false });
    }
    return;
  }

  // What is reported from here on is about this download, and not about a call that is in
  // the middle of its work in the background.
  const ofOthers = takeErrors();
  try {
    onDownloadEvent(event);
  } finally {
    session.errors.push(...takeErrors());
    ofOthers.forEach(reportError);
  }
}

/** Runs what decides on an answer. Whatever happens in it, the download gets one. */
function decide<T>(work: () => T, otherwise: T): T {
  try {
    return work();
  } catch (error) {
    reportError(error instanceof Error ? error.message : String(error));
    return otherwise;
  }
}

function onDownloadEvent(event: DcEvent): void {
  const { data } = session;
  switch (event.kind) {
    case 'progress':
      session.fraction = event.fraction;
      progress(event.text ?? session.text);
      break;
    case 'error':
      reportError(event.text);
      break;
    case 'devinfo': {
      data.identify(event.vendor, event.product, event.serial, event.firmware);
      const known = decide(() => lookupFingerprint(data), null);
      const fingerprint = known ? hexFromBytes(known) : '';
      native('downloadAnswer', { id: event.id, question: event.question, fingerprint });
      break;
    }
    case 'dive': {
      const more = decide(() => addDownloadedDive(data, event, progress), true);
      native('downloadAnswer', { id: event.id, question: event.question, more });
      break;
    }
    case 'done':
      decide(() => saveFingerprint(data), undefined);
      session.vendor = data.vendor;
      session.product = data.product;
      session.fraction = event.fraction;
      session.error = event.error;
      session.state = event.state;
      if (event.connected && data.log.dives.length === 0) {
        session.text = 'No new dives downloaded from dive computer';
      }
      emitState();
      break;
  }
}

// --- Methods --------------------------------------------------------------------------------

export const dcListComputers = (): DiveComputerVendor[] => native('listComputers');

export function dcDownloadStart(args: Args): Record<string, never> {
  if (session.state === 'running') fail('a download is already running');
  const vendor = requireString(args, 'vendor');
  const product = requireString(args, 'product');
  const address = requireString(args, 'address');
  const force = getBool(args, 'force');
  const logPath = directory === '' ? '' : `${directory}/libdivecomputer.log`;
  // By the clock, so that a download from before a reload of the JavaScript has another.
  const id = Math.max(Date.now(), session.id + 1);
  native('downloadStart', {
    id,
    vendor,
    product,
    address,
    btName: getString(args, 'btName'),
    syncTime: getBool(args, 'syncTime'),
    logPath,
  });
  session = {
    ...newSession(),
    id,
    state: 'running',
    vendor,
    product,
    address,
    logPath,
    data: new DeviceData(vendor, product, { force, directory }),
  };
  emitState();
  return NOTHING;
}

export function dcDownloadStatus(): DownloadStatus {
  const { state, data } = session;
  const { dives } = data.log;
  return {
    state,
    text: session.text,
    fraction: session.fraction,
    error: session.error,
    errors: [...session.errors],
    vendor: session.vendor,
    product: session.product,
    address: session.address,
    // As the vendor and the product, only once it is over.
    serial: state === 'running' ? 0 : data.serial,
    firmware: state === 'running' ? 0 : data.firmware,
    diveCount: dives.length,
    dives:
      state === 'running'
        ? []
        : dives.map((dive, index) => ({
            index,
            when: dive.when,
            durationSec: dive.duration,
            maxDepthMm: dive.maxdepth,
          })),
    logPath: session.logPath,
  };
}

/** The download ends by itself soon after, as the events tell. */
export function dcDownloadCancel(): Record<string, never> {
  native('downloadCancel');
  return NOTHING;
}

/** Merges the dives of `indices` into the logbook, by `merge`, and forgets the others. */
export function dcDownloadAccept<T>(args: Args, merge: (log: DiveLog, imported: number) => T): T {
  if (session.state === 'running') fail('the download is still running');
  const { log } = session.data;
  const { indices } = args;
  if (!Array.isArray(indices)) fail("missing required argument 'indices'");
  const keep = new Set<number>();
  for (const index of indices as unknown[]) {
    if (typeof index !== 'number' || !Number.isInteger(index)) {
      fail("'indices' must hold dive indices");
    }
    if (index < 0 || index >= log.dives.length) fail(`no downloaded dive with index ${index}`);
    keep.add(index);
  }

  const declined = log.dives.filter((_, index) => !keep.has(index));
  declined.forEach(unregisterDiveFromDiveSite);
  log.dives = log.dives.filter((_, index) => keep.has(index));
  const result = merge(log, log.dives.length);
  forgetDives();
  return result;
}

export function dcDownloadDiscard(): Record<string, never> {
  if (session.state === 'running') fail('the download is still running');
  forgetDives();
  return NOTHING;
}

function forgetDives(): void {
  session.data.log = new DiveLog();
  session.state = 'idle';
}

export function bleScanStart(args: Args): Record<string, never> {
  const { knownAddresses = [] } = args;
  native('scanStart', { knownAddresses });
  return NOTHING;
}

export function bleScanStop(): Record<string, never> {
  native('scanStop');
  return NOTHING;
}

export function bleScanStatus(): BleScanStatus {
  if (!driver) return { adapter: 'unknown', scanning: false, available: false, devices: [] };
  return native('scanStatus');
}
