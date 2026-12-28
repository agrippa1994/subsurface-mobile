// AI-generated (Claude)
// The SSI site picker, over the form that asked for a site (ssi-site-picker.ts).
import { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { HeaderAction } from '@/components/header-action';
import { StatusView } from '@/components/status-view';
import { SsiSiteBrowser } from '@/features/ssi/ssi-site-browser';
import { endSsiPickerSession, useSsiPickerSession } from '@/features/ssi/ssi-site-picker';
import { t } from '@/i18n';

export default function SsiSitePickerScreen() {
  const session = useSsiPickerSession();
  const router = useRouter();
  useEffect(() => endSsiPickerSession, []);
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: t('ssiPicker.title') }} />
      {session ? (
        <SsiSiteBrowser
          position={session.position}
          onOpenSite={(site) => router.push(`/ssi-site-picker/${site.id}`)}
          onSelect={(site) => {
            router.back();
            session.onSelect(site);
          }}
          onClose={() => router.back()}
        />
      ) : (
        <>
          <HeaderAction
            label={t('common.cancel')}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/dives'))}
          />
          <StatusView
            kind="empty"
            title={t('ssiPicker.noDive')}
            description={t('ssiPicker.noDiveDetail')}
          />
        </>
      )}
    </>
  );
}
