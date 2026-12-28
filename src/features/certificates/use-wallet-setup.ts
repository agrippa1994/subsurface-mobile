// AI-generated (Claude)
// Importing and removing the Wallet signing certificate: pick the .p12, ask for
// its password, store it in the keychain. Used from a card when there is no
// certificate yet, and from the SSI account screen.

import { Alert } from 'react-native';

import { t } from '@/i18n';
import { alertFailure, ask, confirm } from '@/lib/alerts';
import { operationSucceeded } from '@/lib/haptics';
import { withPickedFile } from '@/lib/pick-file';
import {
  useImportWalletIdentity,
  useRemoveWalletIdentity,
  useWalletIdentity,
} from '@/queries/certificates';

const CERTIFICATE_TYPES = ['application/x-pkcs12', 'com.rsa.pkcs-12', '*/*'];

/** The password the certificate is protected with, or null if the user thinks better of it. */
function askPassword(): Promise<string | null> {
  return new Promise((resolve) =>
    Alert.prompt(
      t('certificates.wallet.passwordTitle'),
      t('certificates.wallet.passwordMessage'),
      [
        { text: t('common.cancel'), style: 'cancel', onPress: () => resolve(null) },
        { text: t('common.import'), onPress: (password?: string) => resolve(password ?? '') },
      ],
      'secure-text',
    ),
  );
}

export function useWalletSetup() {
  const identity = useWalletIdentity();
  const importIdentity = useImportWalletIdentity();
  const removeIdentity = useRemoveWalletIdentity();

  /** Whether a certificate is stored afterwards. Says by itself what went wrong. */
  const importCertificate = async (): Promise<boolean> => {
    try {
      const p12Base64 = await withPickedFile(CERTIFICATE_TYPES, (file) => file.base64Sync());
      const password = p12Base64 === null ? null : await askPassword();
      if (p12Base64 === null || password === null) {
        return false;
      }
      await importIdentity.mutateAsync({ p12Base64, password });
      operationSucceeded();
      return true;
    } catch (error) {
      alertFailure(t('certificates.wallet.importFailed'), error);
      return false;
    }
  };

  /** Explains what is needed, then imports. */
  const setUp = async (): Promise<boolean> => {
    const goAhead = await ask({
      title: t('certificates.wallet.setUpTitle'),
      message: t('certificates.wallet.setUpMessage'),
      action: t('certificates.wallet.choose'),
      quiet: true,
    });
    return goAhead && importCertificate();
  };

  const confirmRemove = () =>
    confirm({
      title: t('certificates.wallet.removeTitle'),
      message: t('certificates.wallet.removeMessage'),
      action: t('common.remove'),
      destructive: true,
      onConfirm: () =>
        removeIdentity.mutate(undefined, {
          onError: (error) => alertFailure(t('certificates.wallet.importFailed'), error),
        }),
    });

  return {
    identity: identity.data ?? null,
    canRemove: !!identity.data || identity.isError,
    importing: importIdentity.isPending,
    importCertificate,
    setUp,
    confirmRemove,
  };
}
