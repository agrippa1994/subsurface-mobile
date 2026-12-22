// AI-generated (Claude)
// A plain list of dives, iOS variant: a SwiftUI List of the rows the dive list has.
import { Button, Host, List } from '@expo/ui/swift-ui';
import { accessibilityLabel, listStyle } from '@expo/ui/swift-ui/modifiers';

import { DiveRowContent } from '@/components/dive-row-swift';
import { toDiveRow } from '@/models/dive-list';
import type { DiveSummary, Units } from '@/models';

export type DiveIdListProps = {
  dives: DiveSummary[];
  units: Units;
  onSelect: (id: number) => void;
};


export function DiveIdList({ dives, units, onSelect }: DiveIdListProps) {
  return (
    <Host style={{ flex: 1 }}>
      <List modifiers={[listStyle('plain')]}>
        <List.ForEach data={dives} keyExtractor={(dive) => String(dive.id)} estimatedItemSize={72}>
          {({ item: dive }) => {
            const row = toDiveRow(dive, units);
            return (
              <Button
                onPress={() => onSelect(dive.id)}
                modifiers={[accessibilityLabel(row.accessibilityLabel)]}>
                <DiveRowContent row={row} />
              </Button>
            );
          }}
        </List.ForEach>
      </List>
    </Host>
  );
}
