// AI-generated (Claude)
// The Tools tab: one row per tool in tools.ts.
import { useRouter } from 'expo-router';

import { ActionRow, NativeForm, Section } from '@/components/native-rows';
import { t } from '@/i18n';

import { TOOL_GROUPS } from './tools';

export function ToolsScreen() {
  const router = useRouter();
  return (
    <NativeForm>
      {TOOL_GROUPS.map(({ title, footer, tools }) => (
        <Section key={title} title={t(title)} footer={footer && t(footer)}>
          {tools.map(({ key, systemImage, href }) => (
            <ActionRow
              key={key}
              icon={systemImage}
              label={t(`tools.${key}.title`)}
              detail={t(`tools.${key}.summary`)}
              prominent
              opens
              onPress={() => router.push(href)}
            />
          ))}
        </Section>
      ))}
    </NativeForm>
  );
}
