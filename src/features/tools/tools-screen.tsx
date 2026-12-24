// AI-generated (Claude)
// The Tools tab: one row per tool in tools.ts.
import { useRouter } from 'expo-router';

import { ActionRow, NativeForm, Section } from '@/components/native-rows';
import { t } from '@/i18n';
import { toolsDisclaimer } from '@/models/disclaimer';

import { toolGroups } from './tools';

export function ToolsScreen() {
  const router = useRouter();
  return (
    <NativeForm>
      {toolGroups.map(({ title, tools }) => (
        <Section
          key={title}
          title={t(title)}
          footer={title === 'toolsScreen.planning' ? toolsDisclaimer() : undefined}>
          {tools.map((tool) => (
            <ActionRow
              key={tool.key}
              icon={tool.systemImage}
              label={tool.title}
              detail={tool.summary}
              prominent
              opens
              onPress={() => router.push(tool.href)}
            />
          ))}
        </Section>
      ))}
    </NativeForm>
  );
}
