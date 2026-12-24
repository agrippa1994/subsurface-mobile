// AI-generated (Claude)
// Public API of the dive-health native module: writes dives to Apple Health as
// underwater diving workouts, and reads back the diving workouts already there.
// iOS only - elsewhere there is no native module and `isHealthAvailable` is false.
//
// What a dive becomes in Health is decided in src/models/health-sync.ts; this
// file only carries it across.
import { requireOptionalNativeModule } from 'expo';

import { parseHistory } from './history';
import type { Checkpoint, ForeignWorkout, HealthDive, SyncedWorkout } from './types';

type DiveHealthModule = {
  components(): number;
  history(scope: string): string;
  checkpoint(scope: string, key: string, json: string): void;
  recover(): Promise<void>;
  isAvailable(): boolean;
  canWrite(): boolean;
  requestAuthorization(): Promise<boolean>;
  listDives(): Promise<string>;
  saveDive(json: string): Promise<string>;
  deleteDive(uuid: string): Promise<void>;
};

const native = requireOptionalNativeModule<DiveHealthModule>('DiveHealth');

function required(): DiveHealthModule {
  if (!native) {
    throw new Error('Apple Health is not available on this platform.');
  }
  return native;
}

/** Whether this device has Apple Health at all (not an iPad without it, not Android). */
export function isHealthAvailable(): boolean {
  return native?.isAvailable() ?? false;
}

/** Whether the diver let the app write workouts. Read access cannot be known, by design. */
export function canWriteHealth(): boolean {
  return native?.canWrite() ?? false;
}

/**
 * Asks for access the first time; afterwards resolves at once, since only the
 * Health app can change the answer. Resolves whether workouts may be written.
 */
export function requestHealthAuthorization(): Promise<boolean> {
  return required().requestAuthorization();
}

/** The diving workouts in Health: this app's, by sync key, and other apps' time spans. */
export async function listHealthDives(): Promise<{
  synced: SyncedWorkout[];
  foreign: ForeignWorkout[];
}> {
  return JSON.parse(await required().listDives()) as {
    synced: SyncedWorkout[];
    foreign: ForeignWorkout[];
  };
}

export function healthHistory(scope: string) {
  return parseHistory(required().history(scope));
}

export function checkpoint(scope: string, key: string, value: Checkpoint | null) {
  required().checkpoint(scope, key, value ? JSON.stringify(value) : '');
}

export function recoverHealth() {
  return required().recover();
}

/** The parts of a workout the app may write, in the bits of `HealthPart`. */
export function healthComponents() {
  return required().components();
}

export async function saveHealthDive(
  dive: HealthDive,
  components: number,
  previous: SyncedWorkout | null,
): Promise<SyncedWorkout> {
  const json = await required().saveDive(JSON.stringify({ ...dive, components, previous }));
  return JSON.parse(json);
}

/** Removes a workout the app wrote, with its samples and route. */
export function deleteHealthDive(uuid: string): Promise<void> {
  return required().deleteDive(uuid);
}
