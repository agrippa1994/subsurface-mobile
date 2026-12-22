// AI-generated (Claude)
// vitest harness for the ssrf-core native module.
//
// The tests must exercise the *same* bindings the app runs, not a TypeScript
// reimplementation of them. modules/ssrf-core/scripts/build-host.sh compiles
// the identical cpp/ tree (vendored core + shim + cpp/bindings) for macOS and
// links tests/main.cpp; its `repl` subcommand speaks the same
// `call(method, argsJson) -> envelope` protocol that the JSI bridge speaks.
// This file drives that binary over a pipe.
//
// One process per test file, because the divelog lives in the process: loading
// a logbook and then querying it has to happen in the same one.

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface, type Interface } from 'node:readline';

import { createCore, type AsyncCore, type Carrier } from '../../modules/ssrf-core/src/api';
import { SsrfCoreError } from '../../src/models';
import { HOST_BINARY, XSLT_DIR } from './fixtures';

type Envelope<T> =
  { ok: true; result: T; errors?: string[] } | { ok: false; error: string; errors?: string[] };

type HostCore = Omit<AsyncCore, 'configure'>;

/**
 * A running host binary, with the functions the app calls (modules/ssrf-core/src/api.ts)
 * over a pipe instead of over JSI. So every one of them answers later.
 */
// The functions are put on in the constructor, from the one place they are written.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SsrfHost extends HostCore {}
export class SsrfHost {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly lines: Interface;
  private readonly pending: ((line: string) => void)[] = [];
  private stderr = '';
  private exited?: string;

  constructor(binary: string = HOST_BINARY) {
    const carry = async (method: string, args: object = {}, read?: (reply: never) => unknown) => {
      const reply = await this.call<never>(method, args);
      return read ? read(reply) : reply;
    };
    const { configure: _, ...core } = createCore(carry as unknown as Carrier);
    Object.assign(this, core);
    this.child = spawn(binary, ['repl'], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.lines = createInterface({ input: this.child.stdout });
    this.lines.on('line', (line) => this.pending.shift()?.(line));
    this.child.stderr.on('data', (chunk: Buffer) => {
      this.stderr += chunk.toString();
    });
    this.child.on('exit', (code, signal) => {
      this.exited = `ssrf-smoke exited (code ${code}, signal ${signal})\n${this.stderr}`;
      // Unblock anything still waiting rather than hanging the test run.
      while (this.pending.length > 0) {
        this.pending.shift()?.(JSON.stringify({ ok: false, error: this.exited }));
      }
    });
  }

  /** Runs one API method. Throws SsrfCoreError when the core reports failure. */
  async call<T>(method: string, args: object = {}): Promise<T> {
    if (this.exited) {
      throw new Error(this.exited);
    }
    const line = await new Promise<string>((resolve) => {
      this.pending.push(resolve);
      this.child.stdin.write(`${method}\t${JSON.stringify(args)}\n`);
    });
    const reply = JSON.parse(line) as Envelope<T>;
    if (!reply.ok) {
      throw new SsrfCoreError(reply.error, reply.errors ?? []);
    }
    return reply.result;
  }

  /**
   * Whatever the binary wrote to stderr, which for a sanitizer build is where
   * a report lands. Empty for a clean run.
   */
  get diagnostics(): string {
    return this.stderr;
  }

  async close(): Promise<void> {
    this.child.stdin.end();
    this.lines.close();
    await new Promise<void>((resolve) => {
      if (this.exited) {
        resolve();
        return;
      }
      this.child.on('exit', () => resolve());
    });
  }

  /**
   * Points the core at the stylesheets. On device the native module does this
   * itself with the copy it bundles; here they come out of the submodule, so a
   * test can never pass against a stale vendored copy.
   */
  configure(xsltDir: string = XSLT_DIR): Promise<{ xsltDir: string }> {
    return this.call<{ xsltDir: string }>('configure', { xsltDir });
  }
}
