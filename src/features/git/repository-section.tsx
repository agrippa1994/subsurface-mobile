// AI-generated (Claude)
// Which repository the logbook is synced with, and who commits to it.

import { StyleSheet, Text } from 'react-native';

import {
  fieldError,
  FormButtonRow,
  FormField,
  FormSection,
  type FormFieldProps,
} from '@/components/form';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import type { RepositorySettings } from '@/models/git/sync-config';

import type { RepositoryForm } from './use-repository-form';

/** Not words, so nothing for the keyboard to correct. */
const LITERAL = { autoCapitalize: 'none', autoCorrect: false } as const;

const FIELDS: readonly {
  name: keyof RepositorySettings;
  label: () => string;
  input?: Partial<FormFieldProps>;
}[] = [
  {
    name: 'url',
    label: () => t('gitScreen.url'),
    input: { ...LITERAL, keyboardType: 'url', placeholder: 'git@github.com:you/logbook.git' },
  },
  { name: 'branch', label: () => t('gitScreen.branch'), input: LITERAL },
  { name: 'pathInRepo', label: () => t('gitScreen.pathInRepo'), input: LITERAL },
  { name: 'authorName', label: () => t('gitScreen.commitAuthor') },
  {
    name: 'authorEmail',
    label: () => t('gitScreen.authorEmail'),
    input: { ...LITERAL, keyboardType: 'email-address' },
  },
];

export function RepositorySection({ repository: { form, error, save } }: { repository: RepositoryForm }) {
  const theme = useTheme();
  return (
    <FormSection title={t('gitScreen.repository')} footer={t('gitScreen.repositoryFooter')}>
      {FIELDS.map(({ name, label, input }) => (
        <form.Field key={name} name={name}>
          {(field) => (
            <FormField
              label={label()}
              value={field.state.value}
              onChangeText={field.handleChange}
              onBlur={field.handleBlur}
              error={fieldError(field.state.meta.errors)}
              {...input}
            />
          )}
        </form.Field>
      ))}
      {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
      <FormButtonRow label={t('common.save')} onPress={save} />
    </FormSection>
  );
}

const styles = StyleSheet.create({
  error: {
    fontSize: 15,
  },
});
