// AI-generated (Claude)
// The editor of a list, one card per row: changing a row, what is wrong with it, removing it
// and adding another. What a row's fields are is the caller's.
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { FormButtonRow, FormSection } from '@/components/form';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { RowErrors } from '@/models/editor-rows';

export function RowsEditor<Draft extends { key: string }>({
  drafts,
  errors,
  title,
  fields,
  fixed,
  removeLabel,
  addLabel,
  create,
  onChange,
  children,
}: {
  drafts: readonly Draft[];
  errors: RowErrors;
  /** Of a row, by its number from 1. */
  title: (number: number) => string;
  fields: (draft: Draft, change: (changes: Partial<Draft>) => void) => ReactNode;
  /** Why a row cannot be removed, said in place of the button. */
  fixed?: (draft: Draft) => string | undefined;
  removeLabel: string;
  addLabel: string;
  create: () => Draft;
  onChange: (drafts: Draft[]) => void;
  /** Between the last row and the button that adds one. */
  children?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={styles.container}>
      {drafts.map((draft, index) => {
        const reason = fixed?.(draft);
        return (
          <FormSection key={draft.key} title={title(index + 1)}>
            {fields(draft, (changes) =>
              onChange(
                drafts.map((other) => (other.key === draft.key ? { ...other, ...changes } : other)),
              ),
            )}
            {errors[draft.key] ? (
              <Text style={[styles.note, { color: theme.danger }]}>{errors[draft.key]}</Text>
            ) : null}
            {reason ? (
              <Text style={[styles.note, { color: theme.textSecondary }]}>{reason}</Text>
            ) : (
              <FormButtonRow
                destructive
                label={removeLabel}
                onPress={() => onChange(drafts.filter((other) => other.key !== draft.key))}
              />
            )}
          </FormSection>
        );
      })}
      {children}
      <ActionButton add label={addLabel} onPress={() => onChange([...drafts, create()])} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.four },
  note: { fontSize: 13 },
});
