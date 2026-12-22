// AI-generated (Claude)
// The units in Settings: a preset, or each quantity on its own.
import { useCallback, useState } from 'react';

import type { Units } from '@/models';
import { unitPreset, unitsForSystem, type UnitPresetChoice } from '@/models/units';
import { useSetUnits, useUnits } from '@/queries/settings';

export type UnitsSection = {
  units: Units;
  /**
   * Metric, imperial or custom. Custom stays chosen while the screen is open even
   * when the five happen to match a preset again, so its rows do not vanish
   * under the finger.
   */
  unitPreset: UnitPresetChoice;
  setUnitPreset: (preset: UnitPresetChoice) => void;
  /** Whether the five per-quantity rows are shown. */
  showUnitRows: boolean;
  setUnit: <K extends keyof Units>(key: K, value: Units[K]) => void;
};

export function useUnitsSection(): UnitsSection {
  const units = useUnits();
  const setUnits = useSetUnits();
  const storedPreset = unitPreset(units);
  const [customChosen, setCustomChosen] = useState(storedPreset === 'personalized');
  const shownPreset: UnitPresetChoice = customChosen ? 'personalized' : storedPreset;
  const setUnitPreset = useCallback(
    (preset: UnitPresetChoice) => {
      if (preset === 'personalized') {
        // The current units are where a custom choice starts from.
        setCustomChosen(true);
        return;
      }
      setCustomChosen(false);
      setUnits(unitsForSystem(preset));
    },
    [setUnits],
  );
  const setUnit = useCallback(
    <K extends keyof Units>(key: K, value: Units[K]) => {
      setCustomChosen(true);
      setUnits({ [key]: value } as Partial<Units>);
    },
    [setUnits],
  );

  return {
    units,
    unitPreset: shownPreset,
    setUnitPreset,
    showUnitRows: shownPreset === 'personalized',
    setUnit,
  };
}
