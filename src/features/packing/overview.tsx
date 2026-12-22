import { Text, Pressable, ScrollView, View } from 'react-native';
import { SymbolView } from '@/components/symbol';
import type { Packing } from '@/models/packing';
import { tr, usePackingUi } from './ui';
export function Overview({ lists }: { lists: Packing[] }) {
  const { theme, open, gap, horizontal, link, small, textStyle, meter } = usePackingUi();
  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
    >
      <View style={{ gap: 24 }} collapsable={false}>
        {[false, true].map((template) => {
          const group = lists.filter((l) => l.template === template);
          return (
            <View key={String(template)} style={gap} collapsable={false}>
              <View style={{ ...horizontal, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <Text
                  accessibilityRole="header"
                  style={{ color: theme.text, fontWeight: '700', fontSize: 22 }}
                >
                  {tr(template ? 'templates' : 'trips')}
                </Text>
                {link('+ ' + tr(template ? 'template' : 'trip'), () =>
                  open(template ? 'template' : 'trip'),
                )}
              </View>
              {!group.length && (
                <Text style={small}>{tr(template ? 'templateHint' : 'tripsHint')}</Text>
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
                    style={({ pressed }) => ({
                      ...horizontal,
                      backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
                      padding: 16,
                      borderRadius: 16,
                    })}
                  >
                    <SymbolView
                      name={template ? 'list.bullet.clipboard' : 'suitcase'}
                      size={25}
                      tintColor={theme.action}
                    />
                    <View style={{ flex: 1, gap: 8 }}>
                      <Text style={{ ...textStyle, fontWeight: '600' }}>{l.name}</Text>
                      {template ? (
                        <Text numberOfLines={1} style={small}>
                          {l.lines
                            .slice(0, 4)
                            .map((i) => i.label)
                            .join(', ') || tr('empty')}
                        </Text>
                      ) : (
                        <>
                          <Text style={small}>
                            {count} / {l.lines.length} {tr('packed')}
                          </Text>
                          {meter(l)}
                        </>
                      )}
                    </View>
                    {template && <Text style={small}>{l.lines.length}</Text>}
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
