// AI-generated (Claude)
// The suite runs in UTC (vitest.config.ts), where a wrong offset is always 0 and so always
// right. What converts times is tested with the phone somewhere else.

/** Runs `test` with the phone in a time zone, by its IANA name. */
export function inZone<T>(zone: string, test: () => T): T {
  const before = process.env.TZ;
  // Node reads the zone again on every assignment.
  process.env.TZ = zone;
  try {
    return test();
  } finally {
    process.env.TZ = before;
  }
}
