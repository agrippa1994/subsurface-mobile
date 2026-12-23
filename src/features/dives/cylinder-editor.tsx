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

import { SymbolView } from '@/components/symbol';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FormField, FormSection, OptionField } from '@/components/form';
import { SuggestField } from '@/components/suggest-field';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { CylinderUse, formatGasMix, type Cylinder, type Units } from '@/models';
import {
  newCylinderDraft,
  parseFractionInput,
  type CylinderDraft,
  type CylinderErrors,
} from '@/models/cylinder-edit';
import { labelled, t } from '@/i18n';

const USE_OPTIONS: readonly { value: CylinderUse; readonly label: string }[] = [
  labelled({ value: CylinderUse.OcGas }, () => t('diveForm.use.ocGas')),
  labelled({ value: CylinderUse.Diluent }, () => t('diveForm.use.diluent')),
  labelled({ value: CylinderUse.Oxygen }, () => t('units.gas.oxygen')),
  labelled({ value: CylinderUse.NotUsed }, () => t('diveForm.use.notUsed')),
];

export function CylinderEditor({
  drafts,
  errors,
  descriptions,
  units,
  onChange,
  template = null,
}: {
  drafts: readonly CylinderDraft[];
  errors: CylinderErrors;
  /** Cylinder descriptions the log already knows, for autocomplete. */
  descriptions: readonly string[];
  units: Units;
  onChange: (drafts: CylinderDraft[]) => void;
  /** What Add Cylinder starts from: the default cylinder, or null for a blank row. */
  template?: Cylinder | null;
}) {
  const theme = useTheme();

  const patchRow = (key: string, changes: Partial<CylinderDraft>) => {
    onChange(drafts.map((draft) => (draft.key === key ? { ...draft, ...changes } : draft)));
  };

  return (
    <View style={styles.container}>
      {drafts.map((draft, index) => (
        <FormSection key={draft.key} title={t('dive.cylinderNumber', { number: index + 1 })}>
          <SuggestField
            label={t('common.type')}
            value={draft.description}
            corpus={descriptions}
            placeholder="AL80"
            autoCorrect={false}
            onChange={(description) => patchRow(draft.key, { description })}
          />

          <View style={styles.pair}>
            <FormField
              label={t('diveForm.size', { unit: units.volume })}
              value={draft.sizeText}
              onChangeText={(sizeText) => patchRow(draft.key, { sizeText })}
              keyboardType="decimal-pad"
              placeholder="12"
              style={styles.half}
            />
            <FormField
              label={t('diveForm.working', { unit: units.pressure })}
              value={draft.workingPressureText}
              onChangeText={(workingPressureText) =>
                patchRow(draft.key, { workingPressureText })
              }
              keyboardType="decimal-pad"
              placeholder="232"
              style={styles.half}
            />
          </View>

          <View style={styles.pair}>
            <FormField
              label={t('diveForm.oxygenPercent')}
              value={draft.o2Text}
              onChangeText={(o2Text) => patchRow(draft.key, { o2Text })}
              keyboardType="decimal-pad"
              placeholder="21"
              style={styles.half}
            />
            <FormField
              label={t('diveForm.heliumPercent')}
              value={draft.heText}
              onChangeText={(heText) => patchRow(draft.key, { heText })}
              keyboardType="decimal-pad"
              placeholder="0"
              style={styles.half}
            />
          </View>
          <Text style={[styles.gasName, { color: theme.textSecondary }]}>
            {gasLabel(draft)}
          </Text>

          <View style={styles.pair}>
            <FormField
              label={t('diveForm.start', { unit: units.pressure })}
              value={draft.startText}
              onChangeText={(startText) => patchRow(draft.key, { startText })}
              keyboardType="decimal-pad"
              placeholder="200"
              style={styles.half}
            />
            <FormField
              label={t('diveForm.end', { unit: units.pressure })}
              value={draft.endText}
              onChangeText={(endText) => patchRow(draft.key, { endText })}
              keyboardType="decimal-pad"
              placeholder="50"
              style={styles.half}
            />
          </View>

          <OptionField
            options={USE_OPTIONS}
            value={draft.use}
            onChange={(use) => patchRow(draft.key, { use })}
          />

          {errors[draft.key] ? (
            <Text style={[styles.note, { color: theme.danger }]}>{errors[draft.key]}</Text>
          ) : null}

          {draft.used ? (
            <Text style={[styles.note, { color: theme.textSecondary }]}>
              {t('diveForm.cylinderRecorded')}
            </Text>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => onChange(drafts.filter((other) => other.key !== draft.key))}
              style={({ pressed }) => [pressed ? { opacity: 0.6 } : null]}>
              <Text style={[styles.remove, { color: theme.danger }]}>{t('common.removeCylinder')}</Text>
            </Pressable>
          )}
        </FormSection>
      ))}

      <Pressable
        accessibilityRole="button"
        onPress={() => onChange([...drafts, newCylinderDraft(template, units)])}
        style={({ pressed }) => [
          styles.add,
          {
            backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
          },
        ]}>
        <SymbolView
          name="plus"
          size={16}
          tintColor={theme.accent}
          fallback={<Text style={{ color: theme.accent }}>+</Text>}
        />
        <Text style={[styles.addText, { color: theme.accent }]}>{t('common.addCylinder')}</Text>
      </Pressable>
    </View>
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
  return formatGasMix(o2 ?? 0, he ?? 0);
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.four,
  },
  pair: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  half: {
    flex: 1,
  },
  gasName: {
    fontSize: 13,
  },
  note: {
    fontSize: 13,
  },
  remove: {
    fontSize: 15,
  },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    borderRadius: Spacing.three,
    padding: Spacing.three,
  },
  addText: {
    fontSize: 17,
  },
});
