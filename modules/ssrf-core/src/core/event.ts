// AI-generated (Claude)
// Port of core/event.{h,cpp}, and of the loops over the events of a dive computer, whose code
// is in core/dive.cpp and core/divecomputer.cpp.

import { getCylinderIdxByUse, getCylinderIndex } from './dive';
import { DiveMode, GASMIX_AIR, GASMIX_INVALID, type GasMix } from './gas';
import {
  CylinderUse,
  type Dive,
  type DiveComputer,
  DiveEvent,
  SAMPLE_FLAGS_SEVERITY_MASK,
  SAMPLE_FLAGS_SEVERITY_SHIFT,
  SampleEvent,
} from './model';

/** INT_MAX */
const NEVER = 2147483647;

/** `divemode_text`: how the file calls a dive mode. */
export const DIVEMODE_TEXT: readonly string[] = ['OC', 'CCR', 'PSCR', 'Freedive'];

/** With what the value says of the gas, for a gas switch. */
export function createEvent(
  time: number,
  type: number,
  flags: number,
  value: number,
  name: string,
): DiveEvent {
  const ev = new DiveEvent();
  ev.time = time;
  ev.type = type;
  ev.flags = flags;
  ev.value = value;
  ev.name = name;
  // Percent: o2 in the low 16 bits and, for the second kind, he in the high ones.
  if (type === SampleEvent.GASCHANGE2) {
    ev.gasMix = { o2: (value & 0xffff) * 10, he: (value >> 16) * 10 };
    // The cylinder, as an extension of libdivecomputer's format.
    if (flags > 0) ev.gasIndex = flags - 1;
  } else if (type === SampleEvent.GASCHANGE) {
    ev.gasMix = { o2: (value & 0xffff) * 10, he: 0 };
  }
  return ev;
}

export const isGaschange = (ev: DiveEvent): boolean =>
  ev.type === SampleEvent.GASCHANGE || ev.type === SampleEvent.GASCHANGE2;

export const isDivemodechange = (ev: DiveEvent): boolean => ev.name === 'modechange';

export enum EventSeverity {
  NONE,
  INFO,
  WARN,
  ALARM,
}

/** libdivecomputer has more levels than are told apart here: what is none of the three is none. */
export function getSeverity(ev: DiveEvent): EventSeverity {
  const severity = (ev.flags & SAMPLE_FLAGS_SEVERITY_MASK) >> SAMPLE_FLAGS_SEVERITY_SHIFT;
  return severity >= 2 && severity <= 4 ? severity - 1 : EventSeverity.NONE;
}

export const getFirstEvent = (dc: DiveComputer, name: string): DiveEvent | null =>
  dc.events.find((ev) => ev.name === name) ?? null;

/** The events of one name, in turn. */
export class EventLoop {
  private index = 0;

  constructor(
    private readonly name: string,
    private readonly dc: DiveComputer,
  ) {}

  next(): DiveEvent | null {
    if (!this.name) return null;
    const { events } = this.dc;
    while (this.index < events.length) {
      const ev = events[this.index];
      this.index += 1;
      if (ev.name === this.name) return ev;
    }
    return null;
  }
}

/**
 * The gases breathed, by increasing time. The first is that at the start of the dive, whether
 * the computer tells of it or not.
 */
export class GasmixLoop {
  private firstRun = true;
  private readonly loop: EventLoop;
  private nextEvent: DiveEvent | null = null;
  private lastCylinderIndex = -1;
  private lastTime = 0;

  constructor(
    private readonly dive: Dive,
    private readonly dc: DiveComputer,
  ) {
    this.loop = new EventLoop('gaschange', dc);
  }

  /**
   * The next cylinder and since when it is used. [-1, 0] is air, for a dive without cylinders,
   * and [-1, INT_MAX] the end.
   */
  nextCylinderIndex(): [number, number] {
    const { dive, dc } = this;
    if (this.firstRun) {
      this.firstRun = false;
      this.nextEvent = this.loop.next();
      this.lastTime = 0;
      if (!dive.cylinders.length) {
        this.lastCylinderIndex = -1;
        return [-1, 0];
      }
      // Some computers (Cobalt) do not start with the first cylinder, but say so with a switch
      // in the first sample.
      const ev = this.nextEvent;
      if (ev && ((dc.samples.length && ev.time === dc.samples.time.get(0)) || ev.time <= 1)) {
        this.switchTo(ev);
      } else {
        this.lastCylinderIndex =
          dc.divemode === DiveMode.CCR
            ? Math.max(getCylinderIdxByUse(dive, CylinderUse.DILUENT), 0)
            : 0;
      }
    } else if (this.nextEvent) {
      this.switchTo(this.nextEvent);
    } else {
      this.lastCylinderIndex = -1;
      this.lastTime = NEVER;
    }
    return [this.lastCylinderIndex, this.lastTime];
  }

  private switchTo(ev: DiveEvent): void {
    this.lastCylinderIndex = getCylinderIndex(this.dive, ev, this.dc);
    this.lastTime = ev.time;
    this.nextEvent = this.loop.next();
  }

  /** As nextCylinderIndex(), with the gas. [GASMIX_INVALID, INT_MAX] is the end. */
  next(): [GasMix, number] {
    this.nextCylinderIndex();
    return this.lastGasmix();
  }

  /** The cylinder in use at `time`, and since when. The times asked for must not decrease. */
  cylinderIndexAt(time: number): [number, number] {
    this.advanceTo(time);
    return [this.lastCylinderIndex, this.lastTime];
  }

  /** As cylinderIndexAt(), with the gas. */
  at(time: number): [GasMix, number] {
    this.advanceTo(time);
    return this.lastGasmix();
  }

  hasNext(): boolean {
    return this.firstRun || (this.dive.cylinders.length > 0 && this.nextEvent !== null);
  }

  private advanceTo(time: number): void {
    if (this.firstRun) this.nextCylinderIndex();
    while (this.hasNext() && this.nextEvent!.time <= time) this.nextCylinderIndex();
  }

  private lastGasmix(): [GasMix, number] {
    if (this.lastCylinderIndex >= 0) {
      const cylinder = this.dive.cylinders[this.lastCylinderIndex];
      // The planner has events of a cylinder past the last one: air at the surface.
      return [cylinder ? cylinder.gasmix : GASMIX_AIR, this.lastTime];
    }
    return this.lastTime === 0 ? [GASMIX_AIR, 0] : [GASMIX_INVALID, this.lastTime];
  }
}

/** The dive modes, by increasing time. */
export class DivemodeLoop {
  private last: DiveMode;
  private lastTime = 0;
  private readonly loop: EventLoop;
  private ev: DiveEvent | null;

  constructor(dc: DiveComputer) {
    this.last = dc.divemode;
    this.loop = new EventLoop('modechange', dc);
    this.ev = this.loop.next();
  }

  /** The mode at `time`, and since when. The times asked for must not decrease. */
  at(time: number): [DiveMode, number] {
    while (this.ev && this.ev.time <= time) {
      this.last = this.ev.value;
      this.lastTime = this.ev.time;
      this.ev = this.loop.next();
    }
    return [this.last, this.lastTime];
  }
}
