// AI-generated (Claude)
// The slice of the time axis a profile shows, and the moment the finger is on.
//
// Pinch zooms around the focal point, a two-finger drag pans, a one-finger drag scrubs, and
// a double tap resets. The gesture callbacks run on the JS thread on purpose - a zoom
// rebuilds the drawn paths, which is a JS-side job, and the series are thinned to a few
// hundred points first (see windowPoints) so a rebuild per frame stays cheap.
import { useCallback, useMemo, useState } from 'react';
import { Gesture } from 'react-native-gesture-handler';

const MAX_ZOOM = 40;

/** The visible slice of the time axis, in seconds. */
export type TimeWindow = { from: number; to: number };

function clampWindow(view: TimeWindow, maxSec: number): TimeWindow {
  const minSpan = Math.max(30, maxSec / MAX_ZOOM);
  const span = Math.min(Math.max(view.to - view.from, minSpan), maxSec);
  const from = Math.min(Math.max(view.from, 0), Math.max(0, maxSec - span));
  return { from, to: from + span };
}

/** `left` and `width` are where the time axis lies in the view the gesture is on. */
export function useProfileViewport(maxSec: number, left: number, width: number) {
  const [view, setView] = useState<TimeWindow>({ from: 0, to: maxSec });
  const [scrubSec, setScrubSec] = useState<number | null>(null);
  const axisWidth = Math.max(1, width);

  // Zooming keeps the second under the pinch's focal point where it is, which
  // is what makes a pinch feel attached to the curve rather than to the view.
  const zoomAround = useCallback(
    (factor: number, focalX: number) => {
      setView((current) => {
        const ratio = Math.min(Math.max((focalX - left) / axisWidth, 0), 1);
        const currentSpan = current.to - current.from;
        const anchorSec = current.from + ratio * currentSpan;
        const nextSpan = currentSpan / factor;
        return clampWindow(
          { from: anchorSec - ratio * nextSpan, to: anchorSec + (1 - ratio) * nextSpan },
          maxSec,
        );
      });
    },
    [axisWidth, left, maxSec],
  );

  const panBy = useCallback(
    (deltaX: number) => {
      setView((current) => {
        const seconds = (deltaX / axisWidth) * (current.to - current.from);
        return clampWindow({ from: current.from - seconds, to: current.to - seconds }, maxSec);
      });
    },
    [axisWidth, maxSec],
  );

  const scrubTo = useCallback(
    (px: number) => {
      const ratio = Math.min(Math.max((px - left) / axisWidth, 0), 1);
      setScrubSec(Math.round(view.from + ratio * (view.to - view.from)));
    },
    [axisWidth, left, view.from, view.to],
  );

  // `onChange` hands over the per-frame delta, so no gesture state is kept
  // here: zoom takes scaleChange, pan takes changeX.
  const gesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onChange((event) => zoomAround(event.scaleChange, event.focalX));

    const drag = Gesture.Pan()
      .runOnJS(true)
      .minPointers(2)
      .onChange((event) => panBy(event.changeX));

    const scrub = Gesture.Pan()
      .runOnJS(true)
      .maxPointers(1)
      // A drag up or down is the page scrolling, not the diver looking at a moment.
      .activeOffsetX([-8, 8])
      .failOffsetY([-8, 8])
      .onBegin((event) => scrubTo(event.x))
      .onUpdate((event) => scrubTo(event.x));

    const reset = Gesture.Tap()
      .runOnJS(true)
      .numberOfTaps(2)
      .onEnd(() => {
        setView({ from: 0, to: maxSec });
        setScrubSec(null);
      });

    return Gesture.Simultaneous(pinch, drag, Gesture.Exclusive(reset, scrub));
  }, [maxSec, panBy, scrubTo, zoomAround]);

  return { view, zoomed: view.to - view.from < maxSec - 1, scrubSec, gesture };
}
