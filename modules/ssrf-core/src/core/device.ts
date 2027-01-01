// AI-generated (Claude)
// Port of core/device.{h,cpp}: the dive computers the user has named, and the fingerprints that
// say how far each one has been downloaded. Both tables are sorted.

import { calculateStringHash } from './libdivecomputer';
import type { Device, Dive, FingerprintRecord } from './model';
import { compareStrings, lowerBound } from './numeric';

const compareDevices = (device: Device, model: string, serialNumber: string): number =>
  compareStrings(device.model, model) || compareStrings(device.serialNumber, serialNumber);

function findDevice(devices: Device[], model: string, serial: string): [number, Device | null] {
  const index = lowerBound(devices, (device) => compareDevices(device, model, serial));
  const device = devices[index];
  const found = device !== undefined && compareDevices(device, model, serial) === 0;
  return [index, found ? device : null];
}

export const deviceExists = (devices: Device[], { model, serialNumber }: Device): boolean =>
  findDevice(devices, model, serialNumber)[1] !== null;

/** Adds the device or gives a known one the name. Returns its index, -1 if it cannot be told. */
export function createDeviceNode(
  devices: Device[],
  model: string,
  serialNumber: string,
  nickName: string,
): number {
  if (!model || !serialNumber) return -1;
  const [index, device] = findDevice(devices, model, serialNumber);
  if (device) {
    device.nickName = nickName;
  } else {
    const deviceId = calculateStringHash(serialNumber);
    devices.splice(index, 0, { model, serialNumber, nickName, deviceId });
  }
  return index;
}

export const addToDeviceTable = (devices: Device[], device: Device): number =>
  createDeviceNode(devices, device.model, device.serialNumber, device.nickName);

/** Whether a selected one of these dives is of the device. */
export const deviceUsedBySelectedDive = (dives: readonly Dive[], device: Device): boolean =>
  dives.some((dive) => dive.selected && dive.dcs.some((dc) => dc.deviceid === device.deviceId));

// --- Fingerprints --------------------------------------------------------------------

function findFingerprint(
  table: FingerprintRecord[],
  model: number,
  serial: number,
): [number, FingerprintRecord | null] {
  const index = lowerBound(table, (fp) => fp.model - model || fp.serial - serial);
  const found = table[index];
  const same = found !== undefined && found.model === model && found.serial === serial;
  return [index, same ? found : null];
}

/**
 * How far the computer has been downloaded, if the dive that says so is still among `dives`.
 * A serial number of 0 is fine: the Cressi Edy has none.
 */
export function getFingerprintData(
  table: FingerprintRecord[],
  model: number,
  serial: number,
  dives: readonly Dive[],
): Uint8Array | null {
  if (model === 0) return null;
  const [, found] = findFingerprint(table, model, serial);
  if (!found) return null;
  const hasDive = dives.some((dive) =>
    dive.dcs.some((dc) => dc.deviceid === found.deviceId && dc.diveid === found.diveId),
  );
  return hasDive ? found.rawData : null;
}

export function createFingerprintNode(
  table: FingerprintRecord[],
  model: number,
  serial: number,
  rawData: Uint8Array,
  deviceId: number,
  diveId: number,
): void {
  const [index, found] = findFingerprint(table, model, serial);
  // A new record also for a known computer, so that a copy of the table keeps the old one.
  const record = { model, serial, rawData: rawData.slice(), deviceId, diveId };
  table.splice(index, found ? 1 : 0, record);
}

export function createFingerprintNodeFromHex(
  table: FingerprintRecord[],
  model: number,
  serial: number,
  hexData: string,
  deviceId: number,
  diveId: number,
): void {
  const digits = hexData.replace(/[^0-9a-fA-F]/g, '');
  const raw = new Uint8Array(digits.length >> 1);
  for (let i = 0; i < raw.length; i += 1) raw[i] = parseInt(digits.slice(2 * i, 2 * i + 2), 16);
  createFingerprintNode(table, model, serial, raw, deviceId, diveId);
}

/** `fingerprint_record::get_data()`, as a hex string. */
export const fingerprintHex = (record: FingerprintRecord): string =>
  Array.from(record.rawData, (byte) => byte.toString(16).padStart(2, '0')).join('');
