// AI-generated (Claude)
// A value from 0 to 5 as stars, among React Native views. The Android variant is
// stars.android.tsx.
import { StyleSheet, View } from 'react-native';

import { SymbolView } from '@/components/symbol';
import { Spacing } from '@/constants/theme';

export type StarsProps = {
  value: number;
  size: number;
  tint: string;
  /** Of the stars missing to five, as outlines. Left out, so are they. */
  emptyTint?: string;
};

export function Stars({ value, size, tint, emptyTint }: StarsProps) {
  return (
    <View style={styles.stars}>
      {[1, 2, 3, 4, 5].map((star) =>
        star <= value ? (
          <SymbolView key={star} name="star.fill" size={size} tintColor={tint} />
        ) : emptyTint ? (
          <SymbolView key={star} name="star" size={size} tintColor={emptyTint} />
        ) : null,
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stars: { flexDirection: 'row', gap: Spacing.half },
});
