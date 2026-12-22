import { useEffect, useState } from 'react';
import {
  Alert,
  Text,
  TextInput,
  View,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  FlatList,
} from 'react-native';
import {
  Stack,
  usePreventRemove,
  useNavigation,
  useRouter,
  type NavigationAction,
} from 'expo-router';
import { uuid } from 'expo';
import { appendClipboard } from './clipboard';
import { getStringAsync } from 'expo-clipboard';
import { useQueryClient } from '@tanstack/react-query';
import { HeaderAction } from '@/components/header-action';
import { SymbolView } from '@/components/symbol';
import { GearAction } from '@/features/equipment/action';
import { showError } from '@/features/equipment/ui';
import { queryKeys } from '@/lib/query-keys';
import { savePacking, type EquipmentBook } from '@/lib/logbook-file';
import { applyPacking, copyList, changeList, paste, propose, type Packing } from '@/models/packing';
import { tr, usePackingUi } from './ui';
import { SourcePicker, type Source } from './picker';
import type { EditorTarget } from './destination';

function initial(target: EditorTarget): Packing {
  if (target.mode === 'edit') return target.source;
  const id = uuid.v4();
  if (target.mode === 'duplicate')
    return copyList(target.source, id, target.source.name + ' · ' + tr('copy'));
  if (target.mode === 'trip' && target.source) return copyList(target.source, id, '', false);
  return { id, name: '', lines: [], template: target.mode === 'template' };
}
export function Editor({ book, target }: { book: EquipmentBook; target: EditorTarget }) {
  const { theme, gap, title, row, link, small, textStyle, field, horizontal } = usePackingUi();
  const client = useQueryClient(),
    router = useRouter(),
    navigation = useNavigation();
  const [source] = useState(book);
  const [original] = useState(() => initial(target));
  const [draft, setDraft] = useState(original);
  const [input, setInput] = useState(''),
    [section, setSection] = useState('');
  const [sectionOpen, setSectionOpen] = useState(false);
  const [picker, setPicker] = useState<Source>();
  const [busy, setBusy] = useState(false);
  const [leave, setLeave] = useState<NavigationAction | 'saved'>();
  const dirty =
    !!input ||
    !!section ||
    draft.name !== original.name ||
    draft.lines.length !== original.lines.length ||
    draft.lines.some((line, i) => {
      const old = original.lines[i];
      return (
        line.label !== old.label ||
        line.section !== old.section ||
        line.gear !== old.gear ||
        line.packed !== old.packed
      );
    });
  usePreventRemove(!leave && (busy || dirty), ({ data }) => {
    if (busy) return;
    Alert.alert(tr('discardChanges'), undefined, [
      { text: tr('cancel'), style: 'cancel' },
      { text: tr('abandon'), style: 'destructive', onPress: () => setLeave(data.action) },
    ]);
  });
  useEffect(() => {
    if (!leave) return;
    if (leave !== 'saved') navigation.dispatch(leave);
    else if (target.mode === 'trip' || target.mode === 'duplicate')
      router.replace({ pathname: '/tools/packing', params: { id: draft.id } });
    else router.back();
  }, [leave, navigation, router, target.mode, draft.id]);
  const lines = draft.lines;
  const pending = paste(input, section);
  const staged = propose(lines, pending);
  const templates = source.packing.filter((l) => l.template && l.id !== draft.id);
  const choices = { templates, configs: source.configurations, gear: source.items };
  const available = (['templates', 'configs', 'gear'] as const).filter((k) => choices[k].length);

  async function fromClipboard() {
    try {
      if (!(await appendClipboard(getStringAsync, setInput))) Alert.alert(tr('emptyClipboard'));
    } catch (error) {
      showError(error);
    }
  }
  async function save() {
    if (busy || staged.conflict) return;
    Keyboard.dismiss();
    setBusy(true);
    try {
      const list = { ...draft, name: draft.name.trim(), lines: staged.lines };
      const updated = await savePacking(
        source,
        applyPacking(source.packing, { kind: 'save', list }),
      );
      client.setQueryData(queryKeys.equipment(), updated);
      setLeave('saved');
    } catch (error) {
      setBusy(false);
      showError(error);
    }
  }
  const header = (
    <View collapsable={false} style={gap}>
      {field(draft.template ? 'templateName' : 'tripName', draft.name, (name) =>
        setDraft({ ...draft, name }),
      )}
      {!!available.length && (
        <>
          {title(tr('sources'))}
          {available.map((k) => (
            <View key={k}>
              {row(
                tr(k),
                () => {
                  Keyboard.dismiss();
                  setPicker(k);
                },
                undefined,
                String(choices[k].length),
              )}
            </View>
          ))}
        </>
      )}
      {title(tr('append'))}
      <Text style={small}>{tr('help')}</Text>
      {sectionOpen ? field('section', section, setSection) : null}
      {field('paste', input, setInput)}
      <View style={{ ...horizontal, flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 0 }}>
        {link(tr('clipboard'), fromClipboard)}
        {!sectionOpen && link('+ ' + tr('addSection'), () => setSectionOpen(true))}
      </View>

      {staged.conflict ? (
        <Text accessibilityLiveRegion="polite" style={{ color: theme.danger }}>
          {tr('conflict')} {staged.conflict}
        </Text>
      ) : (
        !!pending.length && (
          <GearAction
            primary
            label={tr('apply')}
            onPress={() => {
              Keyboard.dismiss();
              setDraft({ ...draft, lines: staged.lines });
              setInput('');
            }}
          />
        )
      )}
      {title(tr('preview') + ' · ' + staged.lines.length)}
      {!staged.lines.length && <Text style={small}>{tr('empty')}</Text>}
    </View>
  );
  const data = staged.lines.map((line, index) => ({ line, index }));
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.background }}
      collapsable={false}
    >
      <Stack.Screen options={{ title: tr(target.mode) }} />
      <HeaderAction
        done
        disabled={
          busy || !!staged.conflict || !draft.name.trim() || lines.some((l) => !l.label.trim())
        }
        label={tr('save')}
        onPress={save}
      />
      {picker && (
        <SourcePicker
          picker={picker}
          source={source}
          lines={lines}
          section={section}
          exclude={draft.id}
          close={() => setPicker(undefined)}
          apply={(next) => {
            setDraft((previous) => ({ ...previous, lines: next }));
            setPicker(undefined);
          }}
        />
      )}
      <FlatList
        removeClippedSubviews={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 8 }}
        data={data}
        keyExtractor={(v) => String(v.index)}
        ListHeaderComponent={header}
        renderItem={({ item: { line, index }, index: position }) => (
          <View collapsable={false} style={gap}>
            {!!line.section &&
              line.section !== data[position - 1]?.line.section &&
              title(line.section)}

            {index >= lines.length ? (
              <Text style={{ ...textStyle, color: theme.action, padding: 12 }}>+ {line.label}</Text>
            ) : (
              <View style={horizontal}>
                <View style={{ flex: 1 }}>
                  <TextInput
                    accessibilityLabel={tr('name')}
                    style={{
                      fontSize: 17,
                      color: theme.text,
                      minHeight: 48,
                      backgroundColor: theme.backgroundElement,
                      borderRadius: 12,
                      paddingHorizontal: 12,
                    }}
                    value={line.label}
                    onChangeText={(label) =>
                      setDraft({
                        ...draft,
                        lines: lines.map((l, i) => (i === index ? { ...l, label } : l)),
                      })
                    }
                  />
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr('remove') + ' ' + line.label}
                  style={{ padding: 12 }}
                  onPress={() =>
                    setDraft(changeList(draft, { kind: 'remove', id: draft.id, index }))
                  }
                >
                  <SymbolView name="minus.circle" tintColor={theme.danger} size={22} />
                </Pressable>
              </View>
            )}
          </View>
        )}
      />
    </KeyboardAvoidingView>
  );
}
