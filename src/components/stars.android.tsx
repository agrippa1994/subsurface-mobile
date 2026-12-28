// AI-generated (Claude)
// A value from 0 to 5 as stars, Android variant: Compose icons, since the font that
// symbol.tsx draws from has a star in outline only.
import { Row } from '@expo/ui/jetpack-compose';
import { View } from 'react-native';

import { Host } from '@/components/material/host';
import { M3Icon } from '@/components/material/icon';
import { Spacing } from '@/constants/theme';

import type { StarsProps } from './stars';

export type { StarsProps };

export function Stars({ value, size, tint, emptyTint }: StarsProps) {
  const stars = [1, 2, 3, 4, 5].filter((star) => star <= value || emptyTint);
  return (
    <View aria-hidden pointerEvents="none">
      {/* The size is given, so that a row does not grow once Compose has measured it. */}
      <Host style={{ height: size, width: stars.length * (size + Spacing.half) }}>
        <Row horizontalArrangement={{ spacedBy: Spacing.half }}>
          {stars.map((star) => (
            <M3Icon
              key={star}
              symbol={star <= value ? 'star.fill' : 'star'}
              size={size}
              tint={star <= value ? tint : emptyTint}
            />
          ))}
        </Row>
      </Host>
    </View>
  );
}
