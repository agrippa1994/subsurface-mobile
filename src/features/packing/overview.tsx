// AI-generated (Claude)
import { Text, Pressable, ScrollView, View } from 'react-native';
import { SymbolView } from '@/components/symbol';
import { TextButton } from '@/components/text-button';
import type { Packing } from '@/models/packing';
import { useTheme } from '@/hooks/use-theme';
import { Label, Meter, styles, tr, useOpenPacking } from './ui';
export function Overview({ lists }: { lists: Packing[] }) {
  const theme = useTheme();
  const open = useOpenPacking();
  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
    >
      <View style={{ gap: 24 }} collapsable={false}>
        {[false, true].map((template) => {
          const group = lists.filter((l) => l.template === template);
          return (
            <View key={String(template)} style={styles.stack} collapsable={false}>
              <View style={[styles.line, styles.spread, { flexWrap: 'wrap' }]}>
                <Text
                  accessibilityRole="header"
                  style={{ color: theme.text, fontWeight: '700', fontSize: 22 }}
                >
                  {tr(template ? 'templates' : 'trips')}
                </Text>
                <TextButton
                  label={'+ ' + tr(template ? 'template' : 'trip')}
                  onPress={() => open(template ? 'template' : 'trip')}
                />
              </View>
              {!group.length && (
                <Label small>{tr(template ? 'templateHint' : 'tripsHint')}</Label>
              )}
              {group.map((l) => {
                const count = l.lines.filter((i) => i.packed).length;
                return (
                  <Pressable
                    accessibilityLabel={
                      l.name +
                      ', ' +
                      (template
                        ? l.lines.length + ' ' + tr('items')
                        : count + ' / ' + l.lines.length + ' ' + tr('packed'))
                    }
                    key={l.id}
                    accessibilityRole="button"
                    onPress={() => open(undefined, l.id)}
                    style={({ pressed }) => [
                      styles.line,
                      {
                        backgroundColor: pressed
                          ? theme.backgroundSelected
                          : theme.backgroundElement,
                        padding: 16,
                        borderRadius: 16,
                      },
                    ]}
                  >
                    <SymbolView
                      name={template ? 'list.bullet.clipboard' : 'suitcase'}
                      size={25}
                      tintColor={theme.action}
                    />
                    <View style={{ flex: 1, gap: 8 }}>
                      <Label style={styles.strong}>{l.name}</Label>
                      {template ? (
                        <Label small numberOfLines={1}>
                          {l.lines
                            .slice(0, 4)
                            .map((i) => i.label)
                            .join(', ') || tr('empty')}
                        </Label>
                      ) : (
                        <>
                          <Label small>
                            {count} / {l.lines.length} {tr('packed')}
                          </Label>
                          <Meter list={l} />
                        </>
                      )}
                    </View>
                    {template && <Label small>{l.lines.length}</Label>}
                    <SymbolView name="chevron.right" tintColor={theme.textSecondary} size={16} />
                  </Pressable>
                );
              })}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}
