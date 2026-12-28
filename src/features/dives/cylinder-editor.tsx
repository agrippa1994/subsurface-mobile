// AI-generated (Claude)
// The cylinder rows of the dive editor.
//
// One card per cylinder: description (autocompleted from the tanks the log
// already knows), size and working pressure, gas mix, and the start and end
// pressures the SAC rate is computed from. Everything is text; the parsing and
// the unit conversion live in models/cylinder-edit.ts.
//
// A cylinder the samples or the gas-switch events refer to cannot be removed -
// the bindings refuse it (dive-edit.cpp, apply_cylinders) - so the row does not offer
// a delete button for one, rather than offering it and failing on save.

import { StyleSheet, Text } from 'react-native';

import { FormField, FormFieldRow, OptionField } from '@/components/form';
import { RowsEditor } from '@/components/rows-editor';
import { SuggestField } from '@/components/suggest-field';
import { useTheme } from '@/hooks/use-theme';
import { labelled, t } from '@/i18n';
import { CylinderUse, type Cylinder, type Units } from '@/models';
import { newCylinderDraft, parseFractionInput, type CylinderDraft } from '@/models/cylinder-edit';
import type { RowErrors } from '@/models/editor-rows';
import { gasName } from '@/models/gas';

const USE_OPTIONS: readonly { value: CylinderUse; readonly label: string }[] = [
  labelled({ value: CylinderUse.OcGas }, () => t('diveForm.use.ocGas')),
  labelled({ value: CylinderUse.Diluent }, () => t('diveForm.use.diluent')),
  labelled({ value: CylinderUse.Oxygen }, () => t('units.gas.oxygen')),
  labelled({ value: CylinderUse.NotUsed }, () => t('diveForm.use.notUsed')),
];

type Figure = Extract<keyof CylinderDraft, `${string}Text`>;

export function CylinderEditor({
  drafts,
  errors,
  descriptions,
  units,
  onChange,
  template = null,
}: {
  drafts: readonly CylinderDraft[];
  errors: RowErrors;
  /** Cylinder descriptions the log already knows, for autocomplete. */
  descriptions: readonly string[];
  units: Units;
  onChange: (drafts: CylinderDraft[]) => void;
  /** What Add Cylinder starts from: the default cylinder, or null for a blank row. */
  template?: Cylinder | null;
}) {
  const theme = useTheme();
  return (
    <RowsEditor
      drafts={drafts}
      errors={errors}
      title={(number) => t('dive.cylinderNumber', { number })}
      fields={(draft, change) => {
        const field = (name: Figure, label: string, placeholder: string) => (
          <FormField
            label={label}
            value={draft[name]}
            onChangeText={(text) => change({ [name]: text })}
            keyboardType="decimal-pad"
            placeholder={placeholder}
          />
        );
        return (
          <>
            <SuggestField
              label={t('common.type')}
              value={draft.description}
              corpus={descriptions}
              placeholder="AL80"
              autoCorrect={false}
              onChange={(description) => change({ description })}
            />
            <FormFieldRow>
              {field('sizeText', t('diveForm.size', { unit: units.volume }), '12')}
              {field('workingPressureText', t('diveForm.working', { unit: units.pressure }), '232')}
            </FormFieldRow>
            <FormFieldRow>
              {field('o2Text', t('diveForm.oxygenPercent'), '21')}
              {field('heText', t('diveForm.heliumPercent'), '0')}
            </FormFieldRow>
            <Text style={[styles.gasName, { color: theme.textSecondary }]}>{gasLabel(draft)}</Text>
            <FormFieldRow>
              {field('startText', t('diveForm.start', { unit: units.pressure }), '200')}
              {field('endText', t('diveForm.end', { unit: units.pressure }), '50')}
            </FormFieldRow>
            <OptionField
              options={USE_OPTIONS}
              value={draft.use}
              onChange={(use) => change({ use })}
            />
          </>
        );
      }}
      fixed={(draft) => (draft.used ? t('diveForm.cylinderRecorded') : undefined)}
      removeLabel={t('common.removeCylinder')}
      addLabel={t('common.addCylinder')}
      create={() => newCylinderDraft(template, units)}
      onChange={onChange}
    />
  );
}

/**
 * The mix as the core would name it, so the diver sees "EAN32" while typing 32
 * and can tell at a glance that an empty field means air rather than 0% oxygen.
 */
function gasLabel(draft: CylinderDraft): string {
  const o2 = parseFractionInput(draft.o2Text);
  const he = parseFractionInput(draft.heText);
  if (o2 === null || he === null) {
    return '';
  }
  return gasName({ o2Permille: o2 ?? 0, hePermille: he ?? 0 });
}

const styles = StyleSheet.create({
  gasName: {
    fontSize: 13,
  },
});
