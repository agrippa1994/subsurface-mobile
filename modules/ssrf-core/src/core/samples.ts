// AI-generated (Claude)
// The samples of a dive computer, in columns.
//
// C++ keeps an array of structs of 111 bytes. As JavaScript objects with three arrays each
// they would take about 500, which is 300 MB for 1,000 dives. A column is a typed array that
// is there only if some sample has a value other than the default, so a dive that records
// time, depth and temperature holds 12 bytes per sample.

export const MAX_SENSORS = 10;
export const MAX_O2_SENSORS = 6;
/** The index in `o2sensor` of the pO2 the computer itself settled on. */
export const DC_REPORTED_PPO2 = MAX_O2_SENSORS;
export const NO_SENSOR = -1;

/** One field of every sample. */
export class Column {
  private values: Int32Array | undefined;

  /** What a sample has that nothing was set for. */
  private fallback: number;

  constructor(readonly initial: number) {
    this.fallback = initial;
  }

  /** Gives every sample there is the same value, without a byte for each. */
  reset(value: number): void {
    this.values = undefined;
    this.fallback = value;
  }

  /** Back to no samples. */
  restart(): void {
    this.reset(this.initial);
  }

  /** What a new sample starts with, at a place that may have been used before. */
  clear(index: number): void {
    if (this.values !== undefined || this.fallback !== this.initial) this.set(index, this.initial);
  }

  /** Whether all samples have the same value for having none of their own. */
  sameFallback(other: Column): boolean {
    return !this.values && !other.values && this.fallback === other.fallback;
  }

  /** Whether any sample may have other than the default. */
  get used(): boolean {
    return this.values !== undefined;
  }

  get(index: number): number {
    const values = this.values;
    return values !== undefined && index < values.length ? values[index] : this.fallback;
  }

  set(index: number, value: number): void {
    let values = this.values;
    if (values === undefined) {
      if (value === this.fallback) return;
      values = new Int32Array(Math.max(index + 1, 16));
      if (this.fallback !== 0) values.fill(this.fallback);
      this.values = values;
    } else if (index >= values.length) {
      if (value === this.fallback) return;
      const grown = new Int32Array(Math.max(index + 1, values.length * 2));
      if (this.fallback !== 0) grown.fill(this.fallback, values.length);
      grown.set(values);
      this.values = values = grown;
    }
    values[index] = value;
  }

  /** Takes over `source`'s samples `from` to `to`, moved to start at 0. */
  assign(source: Column, from: number, to: number): void {
    this.fallback = source.fallback;
    if (source.values === undefined || from >= source.values.length) {
      this.values = undefined;
      return;
    }
    this.values = source.values.slice(from, to);
  }

  /** Opens (`by` > 0) or closes (`by` < 0) a gap at `index`, of `length` samples. */
  shift(index: number, by: number, length: number): void {
    const values = this.values;
    if (values === undefined || by === 0) return;
    const moved = new Int32Array(Math.max(length + by, 16));
    if (this.fallback !== 0) moved.fill(this.fallback);
    moved.set(values.subarray(0, Math.min(index, values.length)));
    const rest = by < 0 ? index - by : index;
    if (rest < values.length) {
      const end = Math.min(values.length, length);
      if (end > rest) moved.set(values.subarray(rest, end), by < 0 ? index : index + by);
    }
    this.values = moved;
  }

  /** Gives back what growing has left over. */
  trim(length: number): void {
    if (this.values !== undefined && this.values.length > length) {
      this.values = this.values.slice(0, length);
    }
  }
}

const columns = (count: number, fallback = 0): Column[] =>
  Array.from({ length: count }, () => new Column(fallback));

export class SampleTable {
  /** How many samples there are. */
  length = 0;

  /** s since the start */
  readonly time = new Column(0);
  /** s, of the next deco stop */
  readonly stoptime = new Column(0);
  /** s, -1 for none */
  readonly ndl = new Column(-1);
  /** s */
  readonly tts = new Column(0);
  /** s, remaining bottom time */
  readonly rbt = new Column(0);
  /** mm */
  readonly depth = new Column(0);
  /** mm */
  readonly stopdepth = new Column(0);
  /** mK, 0 for none */
  readonly temperature = new Column(0);
  /** mbar, by slot. `sensor` says which cylinder or transmitter a slot is of. */
  readonly pressure = columns(MAX_SENSORS);
  readonly sensor = columns(MAX_SENSORS);
  /** mbar */
  readonly setpoint = new Column(0);
  /** mbar; see DC_REPORTED_PPO2 for the last */
  readonly o2sensor = columns(MAX_O2_SENSORS + 1);
  /** degrees, -1 for none */
  readonly bearing = new Column(-1);
  /** percent */
  readonly cns = new Column(0);
  /** beats per minute */
  readonly heartbeat = new Column(0);
  /** ml per minute */
  readonly sac = new Column(0);
  /** 0 or 1 */
  readonly inDeco = new Column(0);
  /** 0 or 1 */
  readonly manuallyEntered = new Column(0);

  /** Every column, in an order that is the same for every table. */
  readonly all: readonly Column[] = [
    this.time,
    this.stoptime,
    this.ndl,
    this.tts,
    this.rbt,
    this.depth,
    this.stopdepth,
    this.temperature,
    this.setpoint,
    this.bearing,
    this.cns,
    this.heartbeat,
    this.sac,
    this.inDeco,
    this.manuallyEntered,
    ...this.pressure,
    ...this.sensor,
    ...this.o2sensor,
  ];

  /** Adds a sample of defaults (`emplace_back()`) and returns its index. */
  append(): number {
    const index = this.length;
    // What a cut-off sample left behind.
    for (const column of this.all) column.clear(index);
    this.length += 1;
    return index;
  }

  /** Adds a copy of sample `index` of `source` and returns its index here. */
  appendFrom(source: SampleTable, index: number): number {
    const at = this.append();
    this.copySample(at, source, index);
    return at;
  }

  /** Overwrites sample `to` with sample `from` of `source`. */
  copySample(to: number, source: SampleTable, from: number): void {
    for (let i = 0; i < this.all.length; i += 1) {
      const column = source.all[i];
      if (!this.all[i].sameFallback(column)) this.all[i].set(to, column.get(from));
    }
  }

  /** Opens a sample of defaults before `index`. */
  insert(index: number): void {
    for (const column of this.all) {
      column.shift(index, 1, this.length);
      column.clear(index);
    }
    this.length += 1;
  }

  /** Removes the samples from `from` up to but not including `to`. */
  erase(from: number, to: number): void {
    if (to <= from) return;
    for (const column of this.all) column.shift(from, from - to, this.length);
    this.length -= to - from;
  }

  clear(): void {
    for (const column of this.all) column.restart();
    this.length = 0;
  }

  /** A copy of its own, of all samples or of those from `from` up to `to`. */
  slice(from = 0, to = this.length): SampleTable {
    const copy = new SampleTable();
    copy.length = Math.max(0, to - from);
    for (let i = 0; i < this.all.length; i += 1) copy.all[i].assign(this.all[i], from, to);
    return copy;
  }

  /** Once a dive is read: the columns take no more than they hold. */
  trim(): void {
    for (const column of this.all) column.trim(this.length);
  }

  /** core/sample.cpp: a sensor keeps its slot from sample to sample. */
  addPressure(index: number, sensor: number, mbar: number): void {
    if (!mbar) return;
    for (let slot = 0; slot < MAX_SENSORS; slot += 1) {
      if (this.sensor[slot].get(index) === sensor) {
        this.pressure[slot].set(index, mbar);
        return;
      }
    }
    for (let slot = 0; slot < MAX_SENSORS; slot += 1) {
      if (!this.pressure[slot].get(index)) {
        this.sensor[slot].set(index, sensor);
        this.pressure[slot].set(index, mbar);
        return;
      }
    }
  }
}
