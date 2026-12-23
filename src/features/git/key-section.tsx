// AI-generated (Claude)
// The SSH key the server knows this device by: generated here, or brought along.

import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Alert, Share, StyleSheet, Text } from 'react-native';

import { FormButtonRow, FormSection } from '@/components/form';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { alertFailure, confirm } from '@/lib/alerts';
import { operationSucceeded } from '@/lib/haptics';
import { describePrivateKey } from '@/models/git/ssh-key';
import { useDeleteKey, useGenerateKey, useGitKey, useImportKey } from '@/queries/git-sync';

/** The text of a file the user picks, or null if none was. */
async function pickText(): Promise<string | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: '*/*',
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (picked.canceled) {
    return null;
  }
  const copy = new File(picked.assets[0].uri);
  try {
    return copy.textSync();
  } finally {
    // The cache copy is a private key in plain text; it goes as soon as it
    // has been read, whatever happens next.
    if (copy.exists) {
      copy.delete();
    }
  }
}

function askPassphrase(answered: (passphrase: string) => void) {
  Alert.prompt(
    t('gitScreen.passphrase'),
    t('gitScreen.passphraseMessage'),
    [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.import'), onPress: (value?: string) => answered(value ?? '') },
    ],
    'secure-text',
  );
}

export function KeySection() {
  const theme = useTheme();
  const { data: key } = useGitKey();
  const generateKey = useGenerateKey();
  const importKey = useImportKey();
  const deleteKey = useDeleteKey();

  const generate = () => {
    const run = () =>
      generateKey.mutate(undefined, {
        onSuccess: () => operationSucceeded(),
        onError: (error) => alertFailure(t('gitScreen.generateFailed'), error),
      });
    if (!key) {
      run();
      return;
    }
    confirm({
      title: t('gitScreen.replaceTitle'),
      message: t('gitScreen.replaceMessage'),
      action: t('common.replace'),
      destructive: true,
      onConfirm: run,
    });
  };

  const pick = async () => {
    let text: string | null;
    try {
      text = await pickText();
    } catch (error) {
      alertFailure(t('gitScreen.readFailed'), error);
      return;
    }
    if (text === null) {
      return;
    }
    const store = (passphrase?: string) =>
      importKey.mutate(
        { text, passphrase },
        {
          onSuccess: () => operationSucceeded(),
          onError: (error) => alertFailure(t('gitScreen.importFailed'), error),
        },
      );
    try {
      if (describePrivateKey(text).encrypted) {
        askPassphrase(store);
      } else {
        store();
      }
    } catch (error) {
      alertFailure(t('gitScreen.notPrivate'), error);
    }
  };

  const remove = () =>
    confirm({
      title: t('gitScreen.removeTitle'),
      message: t('gitScreen.removeMessage'),
      action: t('common.remove'),
      destructive: true,
      onConfirm: () =>
        deleteKey.mutate(undefined, {
          onError: (error) => alertFailure(t('gitScreen.removeFailed'), error),
        }),
    });

  const publicKey = key?.publicKey;
  return (
    <FormSection title={t('gitScreen.sshKey')} footer={t('gitScreen.keyFooter')}>
      {publicKey ? (
        <>
          <Text selectable style={[styles.key, { color: theme.text }]}>
            {publicKey}
          </Text>
          <FormButtonRow
            label={t('gitScreen.sharePublicKey')}
            onPress={() => void Share.share({ message: publicKey })}
          />
        </>
      ) : key ? (
        <Text style={[styles.note, { color: theme.textSecondary }]}>
          {t('gitScreen.importedKey')}
        </Text>
      ) : null}
      <FormButtonRow label={t('gitScreen.generateKey')} onPress={generate} />
      <FormButtonRow label={t('gitScreen.importKey')} onPress={() => void pick()} />
      {key ? <FormButtonRow label={t('gitScreen.removeKey')} destructive onPress={remove} /> : null}
    </FormSection>
  );
}

const styles = StyleSheet.create({
  note: {
    fontSize: 15,
  },
  key: {
    fontSize: 13,
    fontFamily: 'Menlo',
  },
});
