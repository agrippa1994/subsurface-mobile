// AI-generated (Claude)
// A plain list of dives, iOS variant: a SwiftUI List of the rows the dive list has.
import { Button, Host, List } from '@expo/ui/swift-ui';
import { accessibilityLabel, listStyle, onAppear } from '@expo/ui/swift-ui/modifiers';

import { DiveRowContent } from '@/components/dive-row-swift';
import { useMountedRows } from '@/hooks/use-mounted-rows';
import { toDiveRow } from '@/models/dive-list';
import type { DiveSummary, Units } from '@/models';

export type DiveIdListProps = {
  dives: DiveSummary[];
  units: Units;
  onSelect: (id: number) => void;
};

export function DiveIdList({ dives, units, onSelect }: DiveIdListProps) {
  const { count, onReached, reports } = useMountedRows(dives.length);
  return (
    <Host style={{ flex: 1 }}>
      <List modifiers={[listStyle('plain')]}>
        {dives.slice(0, count).map((dive, index) => {
          const row = toDiveRow(dive, units);
          return (
            <Button
              key={dive.id}
              onPress={() => onSelect(dive.id)}
              modifiers={[
                accessibilityLabel(row.accessibilityLabel),
                ...(reports(index) ? [onAppear(() => onReached(index))] : []),
              ]}>
              <DiveRowContent row={row} />
            </Button>
          );
        })}
      </List>
    </Host>
  );
}
