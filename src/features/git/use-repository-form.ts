// AI-generated (Claude)
// The repository's settings as a form: checked, and asked about before they start the
// local history over.

import { useForm } from '@tanstack/react-form';
import { useState } from 'react';

import { t } from '@/i18n';
import { confirm } from '@/lib/alerts';
import { operationFailed, operationSucceeded } from '@/lib/haptics';
import { errorText } from '@/models/errors';
import { validateRemoteUrl } from '@/models/git/remote-url';
import {
  validateRepositorySettings,
  type GitSyncConfig,
  type RepositorySettings,
} from '@/models/git/sync-config';
import { useSaveRepositorySettings } from '@/queries/git-sync';

export function useRepositoryForm(config: GitSyncConfig) {
  const saveSettings = useSaveRepositorySettings();
  const [error, setError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      url: config.url,
      branch: config.branch,
      pathInRepo: config.pathInRepo,
      authorName: config.authorName,
      authorEmail: config.authorEmail,
    } satisfies RepositorySettings,
    validators: {
      onSubmit: ({ value }) => {
        const urlProblem = validateRemoteUrl(value.url);
        if (urlProblem !== null) {
          return { fields: { url: urlProblem } };
        }
        const check = validateRepositorySettings(value);
        return check === null ? undefined : { fields: { [check.field]: check.message } };
      },
    },
    onSubmit: async ({ value }) => {
      setError(null);
      try {
        await saveSettings.mutateAsync(value);
        operationSucceeded();
      } catch (caught) {
        operationFailed();
        setError(errorText(caught));
      }
    },
  });

  const save = () => {
    const { url, branch } = form.state.values;
    const movesHistory =
      config.url !== '' && (url.trim() !== config.url || branch.trim() !== config.branch);
    if (!movesHistory) {
      void form.handleSubmit();
      return;
    }
    confirm({
      title: t('gitScreen.switchTitle'),
      message: t('gitScreen.switchMessage'),
      action: t('gitScreen.switch'),
      onConfirm: () => void form.handleSubmit(),
    });
  };

  return { form, error, save };
}

export type RepositoryForm = ReturnType<typeof useRepositoryForm>;
