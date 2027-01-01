// AI-generated (Claude)
// Every logbook of the upstream corpus comes out as the C++ core had it: the file it is saved
// as, the dives in full, the profile of each dive computer and the statistics.
//
// The expectations were recorded with the C++ core at commit 088f9dd, the last one to have it.
// Nothing can record them again, so a hash that changes needs a reason.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../harness/fixtures';
import { digest, type Digest } from '../harness/parity-digest';
import { SsrfHost } from '../harness/ssrf-host';

const golden = JSON.parse(
  readFileSync(join(__dirname, 'fixtures/native-parity.json'), 'utf8'),
) as Record<string, Digest | null>;

/** The C++ multiplies the SAC of 15,528 l/min with a time, which an int does not hold. */
const OVERFLOWS = 'subsurface/dives/TestDiveJDiveLog.jlb';

describe('parity with the C++ core', () => {
  const host = new SsrfHost();
  afterAll(() => host.close());

  it.each(Object.keys(golden))('%s', async (file) => {
    const { statistics, ...rest } = golden[file] ?? { statistics: undefined };
    const expected = golden[file] && (file === OVERFLOWS ? rest : { ...rest, statistics });
    const found = await digest(host, join(REPO_ROOT, file));
    if (expected) expect(found).toMatchObject(expected);
    else expect(found).toBeNull();
  });
});
