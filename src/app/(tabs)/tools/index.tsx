// AI-generated (Claude)
// The Tools tab, iOS variant: a native Form with one row per tool in
// src/features/tools/tools.ts.
import {
  Button,
  Form,
  Host,
  HStack,
  Image,
  Spacer,
  Section,
  Text,
  VStack,
} from '@expo/ui/swift-ui';
import { font, foregroundStyle } from '@expo/ui/swift-ui/modifiers';
import { useRouter } from 'expo-router';

import { toolGroups } from '@/features/tools/tools';
import { toolsDisclaimer } from '@/models/disclaimer';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';

export default function ToolsScreen() {
  const router = useRouter();
  const theme = useTheme();

  return (
    <Host style={{ flex: 1 }} useViewportSizeMeasurement>
      <Form>
        {toolGroups.map(({ title, tools }) => (
          <Section
            key={title}
            title={t(title)}
            footer={title === 'ui.planning' ? <Text>{toolsDisclaimer()}</Text> : undefined}
          >
            {tools.map((tool) => (
              <Button key={tool.key} onPress={() => router.push(tool.href)}>
                <HStack spacing={14}>
                  <Image systemName={tool.systemImage} size={24} />
                  <VStack alignment="leading" spacing={4}>
                    <Text
                      modifiers={[font({ textStyle: 'headline' }), foregroundStyle(theme.text)]}
                    >
                      {tool.title}
                    </Text>
                    <Text
                      modifiers={[
                        font({ textStyle: 'subheadline' }),
                        foregroundStyle(theme.textSecondary),
                      ]}
                    >
                      {tool.summary}
                    </Text>
                  </VStack>
                  <Spacer />
                  <Image
                    systemName="chevron.right"
                    size={14}
                    modifiers={[foregroundStyle(theme.textSecondary)]}
                  />
                </HStack>
              </Button>
            ))}
          </Section>
        ))}
      </Form>
    </Host>
  );
}
