// AI-generated (Claude)
// The rows that set a gas mix: one with a name out of a menu, or oxygen and helium one by one.
import { MenuRow, StepperRow } from '@/components/native-rows';
import { t } from '@/i18n';
import { gasName, mixOf } from '@/models/gas';
import { HE_RANGE, MIX_PRESETS, O2_RANGE, type MixInput } from '@/models/mix-input';

const nameOf = ({ o2Percent, hePercent }: MixInput) => gasName(mixOf(o2Percent, hePercent));

export function MixRows({
  mix,
  onChange,
}: {
  mix: MixInput;
  onChange: (change: Partial<MixInput>) => void;
}) {
  const { o2Percent, hePercent } = mix;
  return (
    <>
      <MenuRow
        label={t('toolsScreen.mix')}
        value={MIX_PRESETS.findIndex(
          (preset) => preset.o2Percent === o2Percent && preset.hePercent === hePercent,
        )}
        shown={nameOf(mix)}
        options={MIX_PRESETS.map((preset, index) => ({ value: index, label: nameOf(preset) }))}
        onChange={(index) => onChange(MIX_PRESETS[index])}
      />
      <StepperRow
        label={`${t('toolsScreen.oxygen')}  ${o2Percent}%`}
        value={o2Percent}
        {...O2_RANGE}
        onChange={(value) => onChange({ o2Percent: value })}
      />
      <StepperRow
        label={`${t('toolsScreen.helium')}  ${hePercent}%`}
        value={hePercent}
        {...HE_RANGE}
        onChange={(value) => onChange({ hePercent: value })}
      />
    </>
  );
}
