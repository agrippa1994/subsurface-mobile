import { Text } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useGear } from '@/features/equipment/data';
import { useTheme } from '@/hooks/use-theme';
import { destination } from '@/features/packing/destination';
import { Overview } from '@/features/packing/overview';
import { Detail } from '@/features/packing/detail';
import { Editor } from '@/features/packing/editor';
import { tr } from '@/features/packing/ui';

export default function PackingScreen() {
  const { data: book } = useGear();
  const params = useLocalSearchParams<{ mode?: string; id?: string }>();
  const theme = useTheme();
  function content() {
    const unavailable = (label: string) => (
      <Text style={{ color: theme.text, padding: 20 }}>{label}</Text>
    );
    if (!book) return unavailable(tr('unavailable'));
    const route = destination(book.packing, params);
    switch (route.kind) {
      case 'overview':
        return <Overview lists={book.packing} />;
      case 'detail':
        return <Detail key={route.source.id} book={book} list={route.source} />;
      case 'editor':
        return <Editor key={book.id} book={book} target={route.target} />;
      case 'invalid':
        return unavailable(tr('invalid'));
    }
  }
  return (
    <>
      <Stack.Screen
        options={{ title: tr('title'), headerLargeTitle: false, headerTransparent: false }}
      />
      {content()}
    </>
  );
}
