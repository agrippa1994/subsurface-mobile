// AI-generated (Claude)
// AddressSanitizer sweep over the whole fixture corpus.
//
// Opt-in (`SSRF_ASAN=1 bun run test`) because it rebuilds the core with
// -fsanitize=address, which takes minutes. Run it after any change to the shim,
// the bindings or the pinned core: memory errors in this codebase surface as
// rare, silent data corruption rather than crashes, so the normal suite catches
// them only by luck. Both bugs found in task 06 - the dangling `current_dive`
// in cpp/shim/selection.cpp and the upstream o2-sensor stack overflow (patch
// 0005 until upstream clamped the loop in po2.cpp) - were found exactly this way.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { DIVES_DIR, MODULE_ROOT, fixture, tempDir } from './harness/fixtures';
import { SsrfHost } from './harness/ssrf-host';

const enabled = process.env.SSRF_ASAN === '1';

describe.skipIf(!enabled)('AddressSanitizer', () => {
  it('reports nothing across every logbook, profile and import', async () => {
    execFileSync(join(MODULE_ROOT, 'scripts/build-host.sh'), ['--asan'], {
      cwd: MODULE_ROOT,
      stdio: 'inherit',
    });
    const binary = join(MODULE_ROOT, 'build/asan/ssrf-smoke');
    expect(existsSync(binary)).toBe(true);

    const work = tempDir('ssrf-asan-');
    const host = new SsrfHost(binary);
    try {
      for (const name of readdirSync(DIVES_DIR).filter((f) => /\.(xml|ssrf)$/.test(f))) {
        try {
          await host.loadFromXML(fixture(name));
        } catch {
          continue; // Not a logbook this API accepts.
        }
        // Everything the app does with a loaded log, so the sweep covers the
        // save path and the profile computation, not just the parser.
        await host.saveToXML(join(work, 'sweep.ssrf'));
        await host.loadFromXML(join(work, 'sweep.ssrf'));
        for (const dive of await host.listDives()) {
          await host.getDive(dive.id);
          await host.getProfile(dive.id);
        }
        await host.listDiveSites();
        await host.getStatistics();

        // A dive shared, taken over and undone, beside the one it came from.
        const shared = join(work, 'shared.ssrf');
        for (const dive of (await host.listDives()).slice(0, 1)) {
          await host.exportSharedDive(dive.id, shared);
          await host.readSharedDive(shared);
          await host.previewSharedDive(shared, { notes: 'swept' });
          await host.addSharedDive(shared, { notes: 'swept' });
          await host.undo();
        }
      }

      await host.clear();
      await host.importFile(fixture('TestDiveDM5.db'));
      await host.importFile(fixture('TestDiveDM4.db'));

      // Every format importFile detects (task 11), each through its own path:
      // the zip reader, the blob decoder, the Suunto JSON importer and the
      // XSLT transform. All of them touch raw buffers, which is exactly where a
      // sanitizer earns its runtime.
      await host.configure();
      for (const name of [
        'TestDiveDM3.SDE',
        'TestDiveDivelogsDE.DLD',
        'Dive_2013-02-02-1614.xml',
        'suunto_ocean_air.json',
        'suunto_nautic_sidemount.json',
        'suunto_nautic_multigas.json',
        'suunto_eon_core_nitrox.json',
        'suunto_ocean_nitrox.json',
      ]) {
        await host.clear();
        await host.importFile(fixture(name));
        for (const dive of await host.listDives()) {
          await host.getProfile(dive.id);
        }
        // Twice, so the merge path over an existing log is swept as well.
        await host.importFile(fixture(name));
      }

      expect(host.diagnostics).not.toContain('AddressSanitizer');
    } finally {
      await host.close();
    }
  }, 1800000);
});
