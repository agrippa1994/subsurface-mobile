// AI-generated (Claude)
// Gives the core in TypeScript what it needs of the device: files, and the native side of the
// dive computer download. Imported for that effect, before the first call (index.ts).

import { createCoreFiles } from './files';
import SsrfCoreModule from './SsrfCoreModule';
import { setDcDriver } from './core/api/download';
import { setCoreFiles } from './core/host';

type Envelope = { ok: true; result: unknown } | { ok: false; error: string };

setCoreFiles(createCoreFiles((from, to) => SsrfCoreModule.replaceFile(from, to)));

setDcDriver({
  call(method, args) {
    const reply = JSON.parse(SsrfCoreModule.dcCall(method, JSON.stringify(args))) as Envelope;
    if (!reply.ok) throw new Error(reply.error);
    return reply.result;
  },
  subscribe(listener) {
    const subscription = SsrfCoreModule.addListener('onCoreEvent', ({ json }) =>
      listener(JSON.parse(json)),
    );
    return () => subscription.remove();
  },
});
