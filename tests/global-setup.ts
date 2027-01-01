// AI-generated (Claude)
// What the suite needs before it runs: the logbooks of the submodule, the native side of the
// dive computer download built for this machine, and stylesheets that are those of the
// submodule.

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { buildDcHost } from './harness/dc-host';
import { DIVES_DIR, MODULE_ROOT } from './harness/fixtures';

export default function setup(): void {
  if (!existsSync(DIVES_DIR)) {
    throw new Error(
      `Fixtures missing at ${DIVES_DIR}. Run: git submodule update --init --recursive`,
    );
  }
  execFileSync('node', [join(MODULE_ROOT, 'scripts/build-stylesheets.mjs'), '--check'], {
    stdio: 'inherit',
  });
  buildDcHost();
}
