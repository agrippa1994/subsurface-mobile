// AI-generated (Claude)
// The tanks of an SSI dive. SSI has a set of fields per purpose, and an old record can fill
// any of them without the rest.

import { flag, fromImperial, positive, type Json } from './raw-fields';
import { amount, tag } from './ssrf-xml';

export type Tank = {
  sizeL: number | null;
  startBar: number | null;
  endBar: number | null;
  o2: number | null;
  he: number | null;
  description: string;
  use?: 'diluent' | 'oxygen';
};

const PSI_TO_BAR = 0.0689476;

function readTank(
  raw: Json,
  names: { vol?: string; start: string; end: string; o2?: string; he?: string },
  description: string,
  use?: Tank['use'],
): Tank | null {
  const sizeL = names.vol ? positive(raw[`${names.vol}_l`]) : null;
  const startBar = fromImperial(raw[`${names.start}_bar`], raw[`${names.start}_psi`], PSI_TO_BAR);
  const endBar = fromImperial(raw[`${names.end}_bar`], raw[`${names.end}_psi`], PSI_TO_BAR);
  const o2 = names.o2 ? positive(raw[names.o2]) : null;
  const he = names.he ? positive(raw[names.he]) : null;

  if (sizeL === null && startBar === null && endBar === null && o2 === null && he === null) {
    return null;
  }
  return { sizeL, startBar, endBar, o2, he, description, use };
}

/** `material` is what the main tank is called: SSI names the others by what they are for. */
export function readTanks(raw: Json, material: string): Tank[] {
  const main = readTank(
    raw,
    {
      vol: 'odin_user_log_tank_vol',
      start: 'odin_user_log_pressure_start',
      end: 'odin_user_log_pressure_end',
    },
    material,
  );
  const tanks: Tank[] = [];
  if (main !== null) {
    // A flag and a percentage, and an old record can carry either without the other.
    const percent = positive(raw.odin_user_log_ean_percent);
    main.o2 = percent !== null && (flag(raw.odin_user_log_ean) || percent !== 21) ? percent : null;
    tanks.push(main);
  }

  const families = [
    ['odin_user_log_xr_back', 'Back gas'],
    ['odin_user_log_xr_deco1', 'Deco 1'],
    ['odin_user_log_xr_deco2', 'Deco 2'],
    ['odin_user_log_xr_deco3', 'Deco 3'],
  ] as const;
  for (const [prefix, description] of families) {
    const tank = readTank(
      raw,
      {
        vol: `${prefix}_vol`,
        start: `${prefix}_start`,
        end: `${prefix}_end`,
        o2: `${prefix}_o2`,
        he: `${prefix}_he`,
      },
      description,
    );
    if (tank !== null) {
      tanks.push(tank);
    }
  }

  const other: (readonly [string, string, Tank['use']?])[] = [
    ['odin_user_log_deco_gas', 'Deco gas'],
    ['odin_user_log_scr_bottom', 'SCR bottom'],
    ['odin_user_log_scr_deco', 'SCR deco'],
    ['odin_user_log_ccr_diluent', 'Diluent', 'diluent'],
    ['odin_user_log_ccr_o2', 'Oxygen', 'oxygen'],
    ['odin_user_log_ccr_bailout01', 'Bailout 1'],
    ['odin_user_log_ccr_bailout02', 'Bailout 2'],
    ['odin_user_log_ccr_bailout03', 'Bailout 3'],
  ];
  for (const [prefix, description, use] of other) {
    const tank = readTank(
      raw,
      {
        vol: `${prefix}_tank_vol`,
        start: `${prefix}_start`,
        end: `${prefix}_end`,
        o2: use === 'oxygen' ? undefined : `${prefix}_o2`,
        he: use === 'oxygen' ? undefined : `${prefix}_he`,
      },
      description,
      use,
    );
    if (tank !== null) {
      if (use === 'oxygen') {
        tank.o2 = 100;
      }
      tanks.push(tank);
    }
  }

  return tanks;
}

/** A tank SSI has no word of, for pressure readings that need one to be on. */
export function tankOfReadings(readings: readonly number[]): Tank {
  return {
    sizeL: null,
    startBar: readings[0],
    endBar: readings[readings.length - 1],
    o2: null,
    he: null,
    description: '',
  };
}

export function tanksXml(tanks: readonly Tank[]): string {
  return tanks
    .map((tank) =>
      tag('cylinder', {
        size: amount(tank.sizeL, 3, ' l'),
        description: tank.description,
        o2: amount(tank.o2, 1, '%'),
        he: amount(tank.he, 1, '%'),
        start: amount(tank.startBar, 3, ' bar'),
        end: amount(tank.endBar, 3, ' bar'),
        use: tank.use,
      }),
    )
    .join('');
}
