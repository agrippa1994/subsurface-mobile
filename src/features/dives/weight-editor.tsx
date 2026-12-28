// AI-generated (Claude)
// The weight rows of the dive editor.
//
// One card per weightsystem: what it was (autocompleted from the log, plus the
// types the core knows) and how much it weighed. Everything is text; the
// parsing and the unit conversion live in models/weight-edit.ts.
//
// Unlike a cylinder, a weightsystem is not referred to from anywhere else in
// the dive - no samples, no gas-switch events - so every row can be removed.

import { FormField, FormSection, FormValueRow } from '@/components/form';
import { RowsEditor } from '@/components/rows-editor';
import { SuggestField } from '@/components/suggest-field';
import { t } from '@/i18n';
import { formatWeight, type Units } from '@/models';
import type { RowErrors } from '@/models/editor-rows';
import { newWeightDraft, totalWeightGrams, type WeightDraft } from '@/models/weight-edit';

export function WeightEditor({
  drafts,
  errors,
  descriptions,
  units,
  onChange,
}: {
  drafts: readonly WeightDraft[];
  errors: RowErrors;
  /** Weight descriptions to complete against. */
  descriptions: readonly string[];
  units: Units;
  onChange: (drafts: WeightDraft[]) => void;
}) {
  return (
    <RowsEditor
      drafts={drafts}
      errors={errors}
      title={(number) => t('diveForm.weightNumber', { number })}
      fields={(draft, change) => (
        <>
          <SuggestField
            label={t('common.type')}
            value={draft.description}
            corpus={descriptions}
            placeholder={t('diveForm.weightTypePlaceholder')}
            autoCorrect={false}
            onChange={(description) => change({ description })}
          />
          <FormField
            label={t('diveForm.weightUnit', { unit: units.weight })}
            value={draft.weightText}
            onChangeText={(weightText) => change({ weightText })}
            keyboardType="decimal-pad"
            placeholder={units.weight === 'lbs' ? '12' : '6'}
          />
        </>
      )}
      removeLabel={t('diveForm.removeWeight')}
      addLabel={t('diveForm.addWeight')}
      create={newWeightDraft}
      onChange={onChange}
    >
      {drafts.length > 1 ? (
        <FormSection>
          <FormValueRow
            label={t('diveForm.totalWeight')}
            value={formatWeight(totalWeightGrams(drafts, units), units)}
          />
        </FormSection>
      ) : null}
    </RowsEditor>
  );
}
