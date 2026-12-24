// AI-generated (Claude)
// The SSH key the server knows this device by: generated here, or brought along.

import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useState } from 'react';
import { Share, StyleSheet, Text } from 'react-native';

import { FormButtonRow, FormField, FormSection } from '@/components/form';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { alertFailure, confirm } from '@/lib/alerts';
import { discard } from '@/lib/files';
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
    discard(copy);
  }
}

/**
 * What a protected key still needs. Asked in the form, not in an alert: only iOS has one
 * that takes text, and `Alert.prompt` does nothing at all on Android.
 */
function Passphrase({
  onImport,
  onCancel,
}: {
  onImport: (passphrase: string) => void;
  onCancel: () => void;
}) {
  const [passphrase, setPassphrase] = useState('');
  return (
    <>
      <FormField
        label={t('gitScreen.passphrase')}
        hint={t('gitScreen.passphraseMessage')}
        value={passphrase}
        onChangeText={setPassphrase}
        onSubmit={() => onImport(passphrase)}
        secureTextEntry
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
      />
      <FormButtonRow label={t('common.import')} onPress={() => onImport(passphrase)} />
      <FormButtonRow label={t('common.cancel')} onPress={onCancel} />
    </>
  );
}

export function KeySection() {
  const theme = useTheme();
  const { data: key } = useGitKey();
  const generateKey = useGenerateKey();
  const importKey = useImportKey();
  const deleteKey = useDeleteKey();
  /** The text of a key that was picked and waits for its passphrase. */
  const [locked, setLocked] = useState<string | null>(null);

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

  const store = (text: string, passphrase?: string) =>
    importKey.mutate(
      { text, passphrase },
      {
        onSuccess: () => {
          setLocked(null);
          operationSucceeded();
        },
        onError: (error) => alertFailure(t('gitScreen.importFailed'), error),
      },
    );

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
    try {
      if (describePrivateKey(text).encrypted) {
        setLocked(text);
      } else {
        store(text);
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
      {locked === null ? (
        <>
          <FormButtonRow label={t('gitScreen.generateKey')} onPress={generate} />
          <FormButtonRow label={t('gitScreen.importKey')} onPress={() => void pick()} />
          {key ? (
            <FormButtonRow label={t('gitScreen.removeKey')} destructive onPress={remove} />
          ) : null}
        </>
      ) : (
        <Passphrase
          onImport={(passphrase) => store(locked, passphrase)}
          onCancel={() => setLocked(null)}
        />
      )}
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
