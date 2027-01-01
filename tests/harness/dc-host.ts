// AI-generated (Claude)
// The native side of the dive computer download for the tests: the same C++ as in the app
// (modules/ssrf-core/dc), in a process of its own, with a simulated dive computer where the
// app has Bluetooth. The app's DcDriver is over JSI, this one over pipes.
//
// A call has to answer at once, as over JSI. So the requests and the replies go through two
// FIFOs, which Node reads and writes synchronously, and only the events come by the event loop.

import { execFileSync, spawn, type ChildProcessByStdio } from 'node:child_process';
import { closeSync, existsSync, openSync, readSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';

import type { DcDriver } from '../../modules/ssrf-core/src/core/api/download';
import { MODULE_ROOT, tempDir } from './fixtures';

/** DC_HOST_BINARY runs the tests against a sanitizer build, see build-dc-host.sh. */
const BINARY = process.env.DC_HOST_BINARY ?? join(MODULE_ROOT, 'build/dc-host/dc-host');

/** Builds what is not up to date, which takes a few seconds the first time. */
export function buildDcHost(): void {
  if (process.env.DC_HOST_BINARY) return;
  execFileSync(join(MODULE_ROOT, 'scripts/build-dc-host.sh'), { stdio: 'pipe' });
}

type Envelope = { ok: true; result: unknown } | { ok: false; error: string };

/** What sim.configure takes: the dives of the simulated Excursion, and how it misbehaves. */
export type SimOptions = {
  dives?: {
    year?: number;
    month?: number;
    day?: number;
    hour?: number;
    minute?: number;
    minutes?: number;
    depthM?: number;
  }[];
  failConnect?: boolean;
  dropAfterWrites?: number;
  silentAfterWrites?: number;
  responseDelayMs?: number;
};

export type SimStatus = {
  connected: boolean;
  connections: number;
  subscribed: boolean;
  writes: number;
  headersServed: number;
  timeSets: number;
  protocolErrors: string[];
};

export class DcHost implements DcDriver {
  private readonly child: ChildProcessByStdio<null, Readable, Readable>;
  private readonly requests: number;
  private readonly replies: number;
  private readonly listeners = new Set<(event: unknown) => void>();
  private readonly exited: Promise<void>;
  private stderr = '';
  private unread = '';

  constructor(binary = BINARY) {
    // Opening a FIFO waits for the other end, which would never come.
    if (!existsSync(binary)) throw new Error(`${binary} is missing: run build-dc-host.sh`);
    const dir = tempDir('dc-host-');
    const [requests, replies] = [join(dir, 'requests'), join(dir, 'replies')];
    execFileSync('mkfifo', [requests, replies]);
    this.child = spawn(binary, [requests, replies], { stdio: ['ignore', 'pipe', 'pipe'] });
    this.child.stderr.on('data', (chunk: Buffer) => {
      this.stderr += chunk.toString();
    });
    this.exited = new Promise((resolve) => this.child.on('close', () => resolve()));
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      const event = JSON.parse(line) as unknown;
      for (const listener of [...this.listeners]) listener(event);
    });
    this.requests = openSync(requests, 'w');
    this.replies = openSync(replies, 'r');
  }

  call(method: string, args: object = {}): unknown {
    writeSync(this.requests, `${method}\t${JSON.stringify(args)}\n`);
    const reply = JSON.parse(this.readLine()) as Envelope;
    if (!reply.ok) throw new Error(reply.error);
    return reply.result;
  }

  subscribe(listener: (event: unknown) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  configureSim(options: SimOptions): SimStatus {
    return this.call('sim.configure', options) as SimStatus;
  }

  simStatus(): SimStatus {
    return this.call('sim.status') as SimStatus;
  }

  /** What the process wrote to stderr, where the report of a sanitizer goes. */
  get diagnostics(): string {
    return this.stderr;
  }

  async close(): Promise<void> {
    closeSync(this.requests);
    await this.exited;
    closeSync(this.replies);
  }

  private readLine(): string {
    const chunk = Buffer.alloc(64 * 1024);
    for (;;) {
      const end = this.unread.indexOf('\n');
      if (end >= 0) {
        const line = this.unread.slice(0, end);
        this.unread = this.unread.slice(end + 1);
        return line;
      }
      const size = readSync(this.replies, chunk);
      if (size === 0) throw new Error(`dc-host is gone\n${this.stderr}`);
      // The replies are ASCII but for the name of a device, and short of the buffer.
      this.unread += chunk.toString('utf8', 0, size);
    }
  }
}
