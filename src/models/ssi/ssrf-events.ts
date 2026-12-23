// AI-generated (Claude)
// SSI's alarms and gas switches as events of an SSRF profile.

import { asObject, flag, list, num, type Json } from './raw-fields';
import { minutes, tag } from './ssrf-xml';
import type { Sample } from './ssrf-samples';

/** libdivecomputer's event numbers, which is what SSRF stores. */
const EVENT = { decoStop: 1, ascent: 3, violation: 7, gasChange: 25 } as const;

type DiveEvent = { sec: number; type: number; name: string; cylinder?: number };

const ALARM_EVENTS: Record<string, { type: number; name: string }> = {
  deco: { type: EVENT.decoStop, name: 'deco stop' },
  violation: { type: EVENT.violation, name: 'violation' },
  // Only for a record with no `fast_ascent`: see readEvents.
  speed: { type: EVENT.ascent, name: 'ascent' },
  fast_ascent: { type: EVENT.ascent, name: 'ascent' },
  UNCONTROLLED_ASCENT: { type: EVENT.ascent, name: 'ascent' },
};

/** Every other alarm key becomes an event under its own name. */
function alarmEvent(key: string): { type: number; name: string } {
  return ALARM_EVENTS[key] ?? { type: 0, name: key.replace(/_/g, ' ').toLowerCase() };
}

/**
 * SSI repeats an alarm on every sample it lasts for. An event is the moment it
 * began, so only the first sample of each unbroken run counts.
 */
export function readEvents(raw: Json, samples: readonly Sample[], cylinders: number): DiveEvent[] {
  const events: DiveEvent[] = [];
  const lastSeen = new Map<string, number>();

  const records = list(raw.odin_user_log_alarmDataset)
    .map(asObject)
    .sort((a, b) => (num(a.position) ?? 0) - (num(b.position) ?? 0));

  for (const record of records) {
    const position = num(record.position);
    if (position === null || samples[position] === undefined) {
      continue;
    }
    const startedHere = new Set<string>();
    for (const [key, value] of Object.entries(record)) {
      if (key === 'position' || !flag(value)) {
        continue;
      }
      // `speed` also fires on ascents the computer did not warn about. Compared with
      // the same dive downloaded from a Puck 4, `fast_ascent` starts at the moments
      // the desktop shows an ascent event and `speed` adds others from 9:35 on.
      if (key === 'speed' && 'fast_ascent' in record) {
        continue;
      }
      const { name } = alarmEvent(key);
      const seen = lastSeen.get(name);
      if (seen === undefined || position - seen > 1) {
        startedHere.add(key);
      }
      lastSeen.set(name, position);
    }
    const named = new Set<string>();
    for (const key of startedHere) {
      const event = alarmEvent(key);
      if (!named.has(event.name)) {
        named.add(event.name);
        events.push({ sec: samples[position].sec, ...event });
      }
    }
  }

  let gas: number | null = null;
  for (const sample of samples) {
    const index = sample.gasIndex;
    if (index === null || index === gas) {
      continue;
    }
    if (index >= 0 && index < cylinders) {
      events.push({ sec: sample.sec, type: EVENT.gasChange, name: 'gaschange', cylinder: index });
    }
    gas = index;
  }

  return events.sort((a, b) => a.sec - b.sec);
}

export function eventsXml(events: readonly DiveEvent[]): string {
  return events
    .map(({ sec, type, name, cylinder }) =>
      tag('event', {
        time: minutes(sec),
        type: type > 0 ? String(type) : null,
        name,
        cylinder: cylinder?.toString(),
      }),
    )
    .join('');
}
