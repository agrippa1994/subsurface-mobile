// AI-generated (Claude)
// A date and a time as two rows, each opening Material's own dialog: the date picker and
// the time picker. iOS has one native DatePicker row for both.
//
// A `when` is the core's: seconds whose UTC fields read as the local wall clock
// (models/wall-clock.ts). The date dialog's day is a UTC one, so it takes and gives those
// fields directly. The days it may offer and the time dialog go by the device's zone, so those
// get the matching real instant, and of the time only its hour and minute are read back.
import {
  DatePickerDialog,
  ListItem,
  Text,
  TimePickerDialog,
  useMaterialColors,
} from '@expo/ui/jetpack-compose';
import { clickable } from '@expo/ui/jetpack-compose/modifiers';
import { useState } from 'react';

import { formatDiveDateMedium, formatDiveTime, uses24HourClock } from '@/models/date-format';
import { instantOf } from '@/models/wall-clock';

import type { WhenRowProps } from '../native-rows.types';
import { M3Icon } from './icon';

const SECONDS_PER_DAY = 86400;

const secondsIntoDay = (when: number) => ((when % SECONDS_PER_DAY) + SECONDS_PER_DAY) % SECONDS_PER_DAY;

const instant = (when: number) => new Date(instantOf(when));

function Row({
  label,
  value,
  icon,
  onPress,
}: {
  label: string;
  value: string;
  icon: 'calendar_month' | 'schedule';
  onPress: () => void;
}) {
  const palette = useMaterialColors();
  return (
    <ListItem colors={{ containerColor: 'transparent' }} modifiers={[clickable(onPress)]}>
      <ListItem.HeadlineContent>
        <Text>{label}</Text>
      </ListItem.HeadlineContent>
      <ListItem.SupportingContent>
        <Text>{value}</Text>
      </ListItem.SupportingContent>
      <ListItem.TrailingContent>
        <M3Icon name={icon} tint={palette.primary} />
      </ListItem.TrailingContent>
    </ListItem>
  );
}

export function WhenRow({ dateLabel, timeLabel, value, onChange, range }: WhenRowProps) {
  const [open, setOpen] = useState<'date' | 'time' | null>(null);
  const choose = (when: number) => {
    setOpen(null);
    // The dialogs keep to whole days at most, so the ends of the range are kept to here.
    onChange(range ? Math.min(range.max, Math.max(range.min, when)) : when);
  };
  return (
    <>
      <Row label={dateLabel} value={formatDiveDateMedium(value)} icon="calendar_month" onPress={() => setOpen('date')} />
      <Row label={timeLabel} value={formatDiveTime(value)} icon="schedule" onPress={() => setOpen('time')} />
      {open === 'date' ? (
        <DatePickerDialog
          initialDate={new Date(value * 1000).toISOString()}
          selectableDates={range ? { start: instant(range.min), end: instant(range.max) } : undefined}
          onDismissRequest={() => setOpen(null)}
          onDateSelected={(date) =>
            choose(Math.floor(date.getTime() / 1000) + secondsIntoDay(value))
          }
        />
      ) : null}
      {open === 'time' ? (
        <TimePickerDialog
          initialDate={instant(value).toISOString()}
          is24Hour={uses24HourClock()}
          onDismissRequest={() => setOpen(null)}
          onDateSelected={(date) =>
            choose(
              value -
                secondsIntoDay(value) +
                date.getHours() * 3600 +
                date.getMinutes() * 60 +
                (value % 60),
            )
          }
        />
      ) : null}
    </>
  );
}
