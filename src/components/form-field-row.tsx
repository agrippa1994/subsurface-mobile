// AI-generated (Claude)
// Fields side by side, all of one width. One for both platforms, beside the fields of
// form.tsx, which exports it.

import { Children, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';

export function FormFieldRow({ children }: { children: ReactNode }) {
  return (
    <View style={styles.row}>
      {Children.map(children, (field) => (
        <View style={styles.field}>{field}</View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  field: {
    flex: 1,
  },
});
