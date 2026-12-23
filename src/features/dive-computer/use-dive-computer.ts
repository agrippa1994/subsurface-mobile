// AI-generated (Claude)
// The state of the download screen, minus the rendering.
//
// The module holds the truth: this hook re-reads the session and the scan whenever
// the module pushes an event, and on mount, so a screen that was closed and opened
// again finds a finished download still waiting for review. It holds no copy of
// anything beyond what the form has chosen.

import { useKeepAwake } from 'expo-keep-awake';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { ScanPermission } from './scan-permission';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { alertFailure, confirm } from '@/lib/alerts';
import { recordProblem } from '@/lib/diagnostics';
import {
  cancelDownload,
  dcListComputers,
  discardDownload,
  downloadStatus,
  openDownloads,
  requestBluetooth,
  startDownload,
  startScan,
  watchDiveComputer,
} from '@/lib/dive-computer';
import { operationFailed, operationSucceeded } from '@/lib/haptics';
import { fromNativePath } from '@/lib/native-path';
import type { BleDevice, BleScanStatus, DiveComputerVendor, DownloadStatus } from '@/models';
import {
  acceptSummary,
  autoSelection,
  connectionChoices,
  describeOutcome,
  matchingDevice,
  type DownloadOutcome,
  type RememberedComputer,
} from '@/models/dive-computer';
import { importNeedsExplaining } from '@/models/transfer';
import { useAcceptDownload } from '@/queries/logbook-mutations';
import {
  useRememberComputer,
  useRememberedComputers,
  useSettings,
  useUpdateSettings,
} from '@/queries/settings';
import { t } from '@/i18n';

export type DiveComputerForm = {
  vendors: DiveComputerVendor[];
  vendor: string;
  product: string;
  /** Empty until picked. A remembered computer may not be in the scan. */
  connection: Pick<BleDevice, 'address' | 'name'> | null;
  products: string[];
  setVendor: (vendor: string) => void;
  setProduct: (product: string) => void;
  setConnection: (device: BleDevice) => void;
  pickRemembered: (computer: RememberedComputer) => void;
  remembered: RememberedComputer[];
};

export type DiveComputerScreen = DiveComputerForm & {
  scan: BleScanStatus;
  choices: BleDevice[];
  showAllDevices: boolean;
  setShowAllDevices: (show: boolean) => void;
  rescan: () => void;
  permissionDenied: boolean;

  force: boolean;
  setForce: (force: boolean) => void;
  syncTime: boolean;
  setSyncTime: (sync: boolean) => void;

  status: DownloadStatus;
  outcome: DownloadOutcome;
  running: boolean;
  canDownload: boolean;
  /** "Retry" once something has gone wrong, as in the legacy app. */
  downloadLabel: string;
  download: () => void;
  cancel: () => void;

  selected: ReadonlySet<number>;
  toggle: (index: number) => void;
  selectAll: () => void;
  selectNone: () => void;
  accepting: boolean;
  accept: () => void;
  discard: () => void;
  shareLog: (() => void) | null;
};

type Picked = Pick<DiveComputerForm, 'vendor' | 'product' | 'connection'>;

const NO_SCAN: BleScanStatus = { adapter: 'unknown', scanning: false, available: true, devices: [] };

export function useDiveComputer(onDone: () => void): DiveComputerScreen {
  const settings = useSettings();
  const update = useUpdateSettings();
  const remembered = useRememberedComputers();
  const remember = useRememberComputer();
  const acceptDownload = useAcceptDownload();

  const [vendors] = useState(dcListComputers);
  // Null until the user has touched the form; until then a scan may fill it in.
  const [picked, setPicked] = useState<Picked | null>(null);
  const [showAllDevices, setShowAllDevices] = useState(false);
  const [force, setForce] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const [scan, setScan] = useState<BleScanStatus>(NO_SCAN);
  const [status, setStatus] = useState<DownloadStatus>(openDownloads);
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => allOf(status));

  const running = status.state === 'running';

  const detected = picked === null ? autoSelection(scan.devices, true) : null;
  const vendor = picked?.vendor ?? detected?.vendor ?? '';
  const product = picked?.product ?? detected?.product ?? '';
  const connection = picked ? picked.connection : (detected?.device ?? null);

  // The screen is held on: iOS suspends the app when it locks, which ends the BLE
  // link and with it the download.
  useKeepAwake();

  // The newest values for the handlers below, which live as long as the screen.
  const form = useRef({ vendor, product, connection, remembered });
  useEffect(() => {
    form.current = { vendor, product, connection, remembered };
  }, [vendor, product, connection, remembered]);

  const beginScan = useCallback((granted: boolean) => {
    setPermissionDenied(!granted);
    if (!granted) {
      return;
    }
    try {
      setScan(startScan(form.current.remembered.map((computer) => computer.address)));
    } catch (error) {
      recordProblem('Bluetooth scan', error);
    }
  }, []);

  const [scanRequest] = useState(() => new ScanPermission());
  const requestScan = useCallback(() => {
    void scanRequest.request(requestBluetooth, beginScan, (error) => {
      setPermissionDenied(true);
      recordProblem('Bluetooth permission', error);
    });
  }, [beginScan, scanRequest]);

  /** Shows a session that is not running: a finished download, or none. */
  const showStatus = useCallback((next: DownloadStatus) => {
    setStatus(next);
    // Every dive is ticked to begin with, as in the legacy app.
    setSelected(allOf(next));
  }, []);

  // A download that reached the dive computer is worth offering again; the device
  // may have corrected which product it is.
  const onDownloadEnded = useCallback(
    (ended: DownloadStatus) => {
      showStatus(ended);
      if (ended.state === 'failed' && ended.diveCount === 0) {
        recordProblem('Dive computer download', new Error(ended.error));
        operationFailed();
      } else if (ended.state === 'finished') {
        operationSucceeded();
      }
      if (ended.state === 'finished' || ended.diveCount > 0) {
        remember({
          vendor: ended.vendor,
          product: ended.product,
          address: ended.address,
          name: form.current.connection?.name ?? '',
        });
      }
    },
    [remember, showStatus],
  );

  useEffect(() => {
    const stop = watchDiveComputer({
      scan: setScan,
      progress: ({ state, text, fraction }) =>
        setStatus((current) => ({ ...current, state, text, fraction })),
      ended: onDownloadEnded,
    });
    requestScan();
    return () => {
      scanRequest.cancel();
      stop();
    };
  }, [requestScan, onDownloadEnded, scanRequest]);

  const setVendor = useCallback((next: string) => {
    setPicked({ vendor: next, product: '', connection: form.current.connection });
  }, []);

  const setProduct = useCallback(
    (next: string) => {
      const { vendor: currentVendor, connection: current } = form.current;
      // As the legacy app: a product that is in the scan brings its connection along.
      const device = matchingDevice(scan.devices, { vendor: currentVendor, product: next });
      setPicked({ vendor: currentVendor, product: next, connection: device ?? current });
    },
    [scan.devices],
  );

  const setConnection = useCallback((device: BleDevice) => {
    const { vendor: currentVendor, product: currentProduct } = form.current;
    setPicked({
      vendor: device.vendor ?? currentVendor,
      product: device.product ?? currentProduct,
      connection: device,
    });
  }, []);

  const pickRemembered = useCallback((computer: RememberedComputer) => {
    setPicked({
      vendor: computer.vendor,
      product: computer.product,
      connection: { address: computer.address, name: computer.name },
    });
  }, []);

  const products = useMemo(
    () => vendors.find((entry) => entry.vendor === vendor)?.products ?? [],
    [vendors, vendor],
  );

  const choices = useMemo(
    () => connectionChoices(scan.devices, showAllDevices),
    [scan.devices, showAllDevices],
  );

  const download = useCallback(() => {
    if (!connection) {
      return;
    }
    try {
      setStatus(
        startDownload({
          vendor,
          product,
          address: connection.address,
          btName: connection.name,
          force,
          syncTime: settings.syncDiveComputerTime,
        }),
      );
    } catch (error) {
      recordProblem('Dive computer download', error);
      alertFailure(t('alerts.downloadFailed'), error);
    }
  }, [connection, force, product, settings.syncDiveComputerTime, vendor]);

  const accept = useCallback(() => {
    void (async () => {
      try {
        const result = await acceptDownload.mutateAsync([...selected]);
        operationSucceeded();
        showStatus(downloadStatus());
        // As an import: a plain result is the toast's to report, with its Undo.
        if (importNeedsExplaining(result)) {
          Alert.alert(t('alerts.downloaded'), acceptSummary(result));
        }
        onDone();
      } catch (error) {
        recordProblem('Accepting downloaded dives', error);
        alertFailure(t('alerts.saveFailed'), error);
      }
    })();
  }, [acceptDownload, onDone, showStatus, selected]);

  const discard = useCallback(() => {
    const finish = () => {
      showStatus(discardDownload());
      onDone();
    };
    if (selected.size === 0) {
      finish();
      return;
    }
    confirm({
      title: t('download.discardTitle'),
      message: t('download.discardMessage'),
      action: t('common.discard'),
      keep: t('download.keepReviewing'),
      destructive: true,
      onConfirm: finish,
    });
  }, [onDone, showStatus, selected.size]);

  const logPath = status.logPath;
  const shareLog = useMemo(() => {
    if (logPath === '' || status.state === 'idle' || status.state === 'running') {
      return null;
    }
    return () => {
      void Sharing.shareAsync(new File(fromNativePath(logPath)).uri, {
        mimeType: 'text/plain',
        UTI: 'public.plain-text',
        dialogTitle: t('download.log'),
      }).catch((error: unknown) => alertFailure(t('alerts.logFailed'), error));
    };
  }, [logPath, status.state]);

  const outcome = useMemo(() => describeOutcome(status), [status]);
  const wentWrong = outcome.kind === 'failed' || outcome.kind === 'cancelled';

  return {
    vendors,
    vendor,
    product,
    connection,
    products,
    setVendor,
    setProduct,
    setConnection,
    pickRemembered,
    remembered,

    scan,
    choices,
    showAllDevices,
    setShowAllDevices,
    rescan: requestScan,
    permissionDenied,

    force,
    setForce,
    syncTime: settings.syncDiveComputerTime,
    setSyncTime: (sync) => update.mutate({ syncDiveComputerTime: sync }),

    status,
    outcome,
    running,
    canDownload: vendor !== '' && product !== '' && connection !== null && !running,
    downloadLabel: wentWrong ? t('download.retry') : t('download.download'),
    download,
    cancel: cancelDownload,

    selected,
    toggle: (index) =>
      setSelected((current) => {
        const next = new Set(current);
        if (!next.delete(index)) {
          next.add(index);
        }
        return next;
      }),
    selectAll: () => setSelected(allOf(status)),
    selectNone: () => setSelected(new Set()),
    accepting: acceptDownload.isPending,
    accept,
    discard,
    shareLog,
  };
}

function allOf(status: DownloadStatus): ReadonlySet<number> {
  return new Set(status.dives.map((dive) => dive.index));
}
