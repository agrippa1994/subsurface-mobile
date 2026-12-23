// AI-generated (Claude)
// The scan for dive computers and the download session, both of which the native module
// holds: this turns its pushed events into calls, and adds what every caller has to do
// around a call.

import { Paths } from 'expo-file-system';
import { PermissionsAndroid, Platform } from 'react-native';

import {
  addCoreEventListener,
  bleScanStart,
  bleScanStatus,
  bleScanStop,
  configureDownloads,
  dcDownloadCancel,
  dcDownloadDiscard,
  dcDownloadStart,
  dcDownloadStatus,
} from '../../modules/ssrf-core/src';
import { toNativePath } from '@/lib/native-path';
import type { BleScanStatus, CoreEvent, DownloadOptions, DownloadStatus } from '@/models';

export {
  dcDownloadCancel as cancelDownload,
  dcDownloadStatus as downloadStatus,
  dcListComputers,
} from '../../modules/ssrf-core/src';

/** Asks Android for what a scan needs. iOS asks by itself when the scan starts. */
export async function requestBluetooth(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true;
  }
  const version = typeof Platform.Version === 'number' ? Platform.Version : 0;
  const permissions =
    version >= 31
      ? [
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        ]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const results = await PermissionsAndroid.requestMultiple(permissions);
  return Object.values(results).every((result) => result === PermissionsAndroid.RESULTS.GRANTED);
}

export function startScan(knownAddresses: string[]): BleScanStatus {
  bleScanStart(knownAddresses);
  return bleScanStatus();
}

/** The session as it is, for a screen that opens: an earlier download may await its review. */
export function openDownloads(): DownloadStatus {
  // Before the first status, or the log would land next to nothing useful.
  configureDownloads(toNativePath(Paths.cache.uri).replace(/\/$/, ''));
  return dcDownloadStatus();
}

export function startDownload(options: DownloadOptions): DownloadStatus {
  bleScanStop();
  dcDownloadStart(options);
  return dcDownloadStatus();
}

export function discardDownload(): DownloadStatus {
  dcDownloadDiscard();
  return dcDownloadStatus();
}

/** Scan results come in a burst; one re-read per burst is plenty. */
const SCAN_BURST_MS = 150;

type DownloadProgress = Extract<CoreEvent, { type: 'download' }>;

/**
 * Tells how the scan and the download go on, until the returned function ends both.
 * `progress` has all that moves during a download, `ended` the whole status after it.
 */
export function watchDiveComputer(on: {
  scan: (status: BleScanStatus) => void;
  progress: (event: DownloadProgress) => void;
  ended: (status: DownloadStatus) => void;
}): () => void {
  let burst: ReturnType<typeof setTimeout> | null = null;
  const subscription = addCoreEventListener((event) => {
    if (event.type === 'download') {
      if (event.state === 'running') {
        on.progress(event);
      } else {
        const status = dcDownloadStatus();
        if (status.state !== 'running') {
          on.ended(status);
        }
      }
    } else {
      burst ??= setTimeout(() => {
        burst = null;
        on.scan(bleScanStatus());
      }, SCAN_BURST_MS);
    }
  });
  return () => {
    subscription.remove();
    if (burst !== null) {
      clearTimeout(burst);
    }
    bleScanStop();
    // The back gesture is off while running, but the screen can still go away
    // (another tab replacing the stack). Better a cancel than an orphan.
    if (dcDownloadStatus().state === 'running') {
      dcDownloadCancel();
    }
  };
}
