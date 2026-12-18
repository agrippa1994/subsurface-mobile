// AI-generated (Claude)
import { asObject, flag, list, num, positive, type Json } from './raw-fields';
import { attr, fixed, minutes } from './ssrf-xml';

/** Above this a reading is not in bar, and there is no telling what it is in. */
const MAX_PLAUSIBLE_BAR = 500;

// --- Samples ---------------------------------------------------------------

export type Sample = {
  sec: number;
  depthM: number;
  tempC: number | null;
  pressureBar: [number | null, number | null];
  ndlSec: number | null;
  inDeco: boolean | null;
  stopDepthM: number | null;
  stopSec: number | null;
  ttsSec: number | null;
  cns: number | null;
  heartbeat: number | null;
  bearing: number | null;
  setpointBar: number | null;
  gasIndex: number | null;
};

type NumericField =
  | 'ndlSec'
  | 'ttsSec'
  | 'stopSec'
  | 'stopDepthM'
  | 'cns'
  | 'setpointBar'
  | 'heartbeat'
  | 'bearing';

function plausibleBar(value: unknown): number | null {
  const bar = positive(value);
  return bar !== null && bar <= MAX_PLAUSIBLE_BAR ? bar : null;
}

function nullableSeries(value: unknown): (number | null)[] {
  return list(value).map(num);
}

// Preview and export accept the same records, including gaps in flat datasets.
function visitDepths(raw: Json, visit: (sec: number, depthM: number, index: number, record?: Json) => void) {
  const records = list(raw.odin_user_log_diveSamples);
  if (records.length) {
    records.forEach((value, index) => {
      const record = asObject(value);
      const ms = num(record.t);
      const depth = num(record.d);
      if (ms !== null && depth !== null) visit(Math.round(ms / 1000), Math.abs(depth), index, record);
    });
    return;
  }
  const depths = list(raw.odin_user_log_depthDataset);
  if (!depths.length) return;
  const durationSec = (positive(raw.odin_user_log_divetime) ?? 0) * 60;
  const interval = durationSec > 0 ? Math.max(1, Math.round(durationSec / depths.length)) : 5;
  depths.forEach((value, index) => {
    const depth = num(value);
    if (depth !== null) visit((index + 1) * interval, Math.abs(depth), index);
  });
}

export function sampleSummary(raw: Json) {
  let sampleEnd = 0;
  let sampleDepth = 0;
  let hasSamples = false;
  visitDepths(raw, (sec, depth) => {
    sampleEnd = hasSamples ? Math.max(sampleEnd, sec) : sec;
    sampleDepth = Math.max(sampleDepth, depth);
    hasSamples = true;
  });
  return { sampleEnd, sampleDepth, hasSamples };
}

export function readSamples(raw: Json): Sample[] {
  const tankSeries = nullableSeries(raw.odin_user_log_tankPressureDataset);
  const heartSeries = nullableSeries(raw.odin_user_log_heartRateDataset);
  const temps = nullableSeries(raw.odin_user_log_tempDataset);
  const samples: Sample[] = [];
  visitDepths(raw, (sec, depthM, index, record) => {
    if (record) {
      const tank = asObject(record.pr);
      const tankIndex = num(tank.t) ?? 0;
      const fromRecord = plausibleBar(tank.v);
      const stop = asObject(record.de);
      const stopDepth = num(stop.d);
      const setpoint = positive(record.sp);
      const inDeco = record.dr;
      const ndl = num(record.ndl);

      samples.push({
        sec,
        depthM,
        tempC: num(record.te),
        pressureBar: [
          (tankIndex === 0 ? fromRecord : null) ??
            plausibleBar(record.pressure) ??
            plausibleBar(tankSeries[index]),
          tankIndex === 1 ? fromRecord : null,
        ],
        // Zero is a real reading here: the limit ran out, and the next sample must
        // not inherit the previous minutes.
        ndlSec: ndl === null ? null : ndl * 60,
        inDeco: typeof inDeco === 'boolean' || inDeco === 0 || inDeco === 1 ? flag(inDeco) : null,
        stopDepthM: stopDepth === null ? null : Math.abs(stopDepth),
        stopSec: num(stop.t),
        ttsSec: num(stop.tts),
        cns: num(record.cn),
        heartbeat: num(record.hb) ?? heartSeries[index] ?? null,
        bearing: num(record.b),
        // Bar is the only scale a sensible setpoint fits.
        setpointBar: setpoint !== null && setpoint <= 3 ? setpoint : null,
        gasIndex: num(asObject(record.gm).index),
      });
      return;
    }
    samples.push({
      sec,
      depthM,
      tempC: temps[index] ?? null,
      pressureBar: [plausibleBar(tankSeries[index]), null],
      ndlSec: null,
      inDeco: null,
      stopDepthM: null,
      stopSec: null,
      ttsSec: null,
      cns: null,
      heartbeat: heartSeries[index] ?? null,
      bearing: null,
      setpointBar: null,
      gasIndex: null,
    });
  });
  return samples.sort((a, b) => a.sec - b.sec);
}

/**
 * Written as the core writes them: a value appears when it changes, because the
 * parser starts each sample as a copy of the previous one (parse.cpp, sample_start).
 * Pressure alone is not carried over, so it is always written.
 */
export function samplesXml(samples: readonly Sample[]): string {
  let out = '';
  let previous: Sample | null = null;

  for (const sample of samples) {
    let line = `  <sample${attr('time', minutes(sample.sec))}${attr('depth', `${fixed(sample.depthM, 3)} m`)}`;

    if (sample.tempC !== null && sample.tempC !== previous?.tempC) {
      line += attr('temp', `${fixed(sample.tempC, 2)} C`);
    }
    sample.pressureBar.forEach((bar, index) => {
      if (bar !== null) {
        line += attr(`pressure${index}`, `${fixed(bar, 3)} bar`);
      }
    });
    // Unset is zero to the core, so a first sample has no need to say so.
    const changed = (key: NumericField): boolean => {
      const value = sample[key];
      return value !== null && value !== (previous?.[key] ?? 0);
    };
    const written = <K extends NumericField>(key: K): number => sample[key] as number;

    if (changed('ndlSec')) {
      line += attr('ndl', minutes(written('ndlSec')));
    }
    if (changed('ttsSec')) {
      line += attr('tts', minutes(written('ttsSec')));
    }
    if (sample.inDeco !== null && sample.inDeco !== (previous?.inDeco ?? false)) {
      line += attr('in_deco', sample.inDeco ? '1' : '0');
    }
    if (changed('stopSec')) {
      line += attr('stoptime', minutes(written('stopSec')));
    }
    if (changed('stopDepthM')) {
      line += attr('stopdepth', `${fixed(written('stopDepthM'), 3)} m`);
    }
    if (changed('cns')) {
      line += attr('cns', `${Math.round(written('cns'))}%`);
    }
    if (changed('setpointBar')) {
      line += attr('po2', `${fixed(written('setpointBar'), 3)} bar`);
    }
    if (changed('heartbeat')) {
      line += attr('heartbeat', String(Math.round(written('heartbeat'))));
    }
    if (changed('bearing')) {
      line += attr('bearing', String(Math.round(written('bearing'))));
    }

    out += `${line} />\n`;
    previous = sample;
  }
  return out;
}
