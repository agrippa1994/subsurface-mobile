// AI-generated (Claude)
// Port of core/po2.{h,cpp}: the pO2 of a rebreather dive, from its sensors.

import { DiveMode } from './gas';
import type { DiveComputer } from './model';
import { idiv } from './numeric';
import { MAX_O2_SENSORS } from './samples';

/** mbar, by sensor. */
type Readings = Int32Array | number[];

/**
 * The pO2 to use for successive points of a CCR or PSCR dive, as the dive computer's own
 * voting has it. Ask in order of time: a sensor that reports nothing keeps its last reading.
 */
export class CcrPo2Loop {
  private readonly lastSensor = new Int32Array(MAX_O2_SENSORS);
  private readonly valid = new Int32Array(MAX_O2_SENSORS);

  constructor(private readonly dc: DiveComputer) {}

  /**
   * Whether the samples carry readings that override the setpoint. If not, the caller keeps
   * to its own way with the mode: none for OC, pscrO2() for a PSCR without sensors.
   */
  usesSensors(): boolean {
    const { divemode, noO2sensors } = this.dc;
    return divemode === DiveMode.CCR || (divemode === DiveMode.PSCR && noO2sensors !== 0);
  }

  /**
   * `o2sensor` is completed in place with what is carried forward. `fallback` is for when no
   * sensor has a reading. The result never is above the ambient pressure. All in mbar.
   */
  next(o2sensor: Readings, fallback: number, ambient: number, offset = 0): number {
    const sensors = Math.min(this.dc.noO2sensors, MAX_O2_SENSORS);
    for (let j = 0; j < sensors; j += 1) {
      if (o2sensor[offset + j]) this.lastSensor[j] = o2sensor[offset + j];
      else o2sensor[offset + j] = this.lastSensor[j];
    }
    return Math.min(this.vote(o2sensor, offset, sensors, fallback), ambient);
  }

  /**
   * Shearwater's voting: as long as there are three sensors or more, one that differs by
   * more than 20% from the closest is out.
   */
  private vote(o2sensor: Readings, offset: number, sensors: number, fallback: number): number {
    const valid = this.valid;
    let count = 0;
    let sum = 0;
    for (let i = 0; i < sensors; i += 1) {
      const reading = o2sensor[offset + i];
      if (!reading) continue;
      let at = count;
      for (; at > 0 && valid[at - 1] > reading; at -= 1) valid[at] = valid[at - 1];
      valid[at] = reading;
      count += 1;
      sum += reading;
    }
    if (count === 0) return fallback;

    let min = 0;
    let max = count - 1;
    while (max - min > 1) {
      const limit = idiv(idiv(sum, max - min + 1), 5);
      if (valid[min + 1] - valid[min] > limit) {
        sum -= valid[min];
        min += 1;
      } else if (valid[max] - valid[max - 1] > limit) {
        sum -= valid[max];
        max -= 1;
      } else {
        break;
      }
    }
    return idiv(sum, max - min + 1);
  }
}
