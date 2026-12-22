// AI-generated (Claude)
// How many rows of a long SwiftUI List there are, counted from the top.
//
// Rows are mounted from the top down and then stay, which is what keeps scrolling smooth.
// @expo/ui's own List.ForEach recycles them instead, which takes JS an answer for every
// row that comes into view: a list of 186 dives lost twice the frames. All rows at once is
// as smooth, but each costs some 0.4 MB and holds up the launch.

import { useCallback, useEffect, useState } from 'react';

const FIRST_ROWS = 40;
/** What is mounted before anyone scrolls. */
const IDLE_ROWS = 200;
/** Few and large, since the List lays itself out again with every step. */
const ROW_STEP = 80;
/** How many rows there are to be below the one that has come into view. */
const ROWS_AHEAD = 120;
/** One row in so many says that it has come into view. */
const REACH_EVERY = 10;

export type MountedRows = {
  count: number;
  /** For `onAppear` of the row at `index`: mounts more if it is near the end of them. */
  onReached: (index: number) => void;
  /** Whether that row is one of those that have to say so. */
  reports: (index: number) => boolean;
};

const reports = (index: number) => index % REACH_EVERY === 0;

export function useMountedRows(total: number): MountedRows {
  const [count, setCount] = useState(FIRST_ROWS);
  const target = Math.min(total, IDLE_ROWS);
  useEffect(() => {
    if (count >= target) return;
    // Not while the first rows are being drawn, which is when it would show.
    const wait = count <= FIRST_ROWS ? 1000 : 100;
    const timer = setTimeout(() => setCount(count + ROW_STEP), wait);
    return () => clearTimeout(timer);
  }, [count, target]);
  const onReached = useCallback((index: number) => {
    setCount((current) =>
      index + ROWS_AHEAD > current ? index + ROWS_AHEAD + ROW_STEP : current,
    );
  }, []);
  return { count, onReached, reports };
}
