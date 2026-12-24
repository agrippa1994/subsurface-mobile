// AI-generated (Claude)
// What crosses to HealthDiveStore.swift and back, as JSON. The app decides what a dive
// becomes in these terms (src/models/health-sync.ts), and what to do about each
// (src/models/health-plan.ts).

/**
 * The parts of a workout beside the workout itself. The diver can refuse access to each, so
 * they are told apart, one bit each. HealthDiveStore.swift has the same.
 */
export const HealthPart = {
  depth: 1,
  waterTemperature: 2,
  heartRate: 4,
  route: 8,
} as const;

/** One value at an offset from the start of the dive. */
export type HealthPoint = { sec: number; value: number };

/** A quantity in metadata: native turns it into an HKQuantity in `unit`. */
export type HealthQuantity = {
  key: string;
  value: number;
  unit: 'm' | 'degC' | 'L/min' | 'kPa' | 'kg';
};

/** The dive computer, as HealthKit's HKDevice describes a device. */
export type HealthDevice = {
  name: string;
  manufacturer: string | null;
  model: string;
  firmware: string | null;
  serial: string | null;
};

/** A marker on the workout's timeline: a gas switch, a bookmark, an alarm. */
export type HealthEvent = { sec: number; name: string };

/** Everything there is to write of one dive. */
export type HealthDive = {
  /** Logical identity shared across loads and launches. */
  key: string;
  /** Changes whenever anything written below would change. */
  hash: string;
  /** Real instants, milliseconds since the epoch. */
  startMs: number;
  endMs: number;
  /** Seconds east of UTC when the computer said, for HKMetadataKeyTimeZone. */
  timezoneOffsetSec: number | null;
  salinity: 'fresh' | 'salt' | null;
  /** Air temperature at the surface, degrees C: HKMetadataKeyWeatherTemperature. */
  airTempC: number | null;
  location: { latitude: number; longitude: number } | null;
  device: HealthDevice | null;
  depth: HealthPoint[];
  waterTemperature: HealthPoint[];
  heartRate: HealthPoint[];
  events: HealthEvent[];
  /** Plain values under the app's own metadata keys. */
  metadata: Record<string, string | number>;
  quantities: HealthQuantity[];
};

/** A workout this app wrote, as it is in Health. */
export type SyncedWorkout = {
  uuid: string;
  key: string;
  hash: string;
  version: number;
  /** The parts it has, in the bits of `HealthPart`. */
  components: number;
};

/** A diving workout of another app. */
export type ForeignWorkout = Pick<HealthDive, 'startMs' | 'endMs'> & { source: string };

/** What was last known to be the same here and in Health, of one dive. */
export type Checkpoint = { local: string; remote: SyncedWorkout | null; alias: string };
/** By the identity of the dive. */
export type History = Record<string, Checkpoint>;
