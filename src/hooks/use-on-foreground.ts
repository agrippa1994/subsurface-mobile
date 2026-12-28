// AI-generated (Claude)
import { useEffect, useEffectEvent } from 'react';
import { AppState } from 'react-native';

/** Runs `callback` each time the app comes back to the foreground, but not on mount. */
export function useOnForeground(callback: () => void): void {
  const onForeground = useEffectEvent(callback);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        onForeground();
      }
    });
    return () => subscription.remove();
  }, []);
}
