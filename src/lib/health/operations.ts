// AI-generated (Claude)
/** All callers of a coalesced sync wait for the final pass. Disable invalidates
 * the running pass between native calls. Removal takes exclusive ownership. */
export class HealthOperations<T> {
  private generation = 0;
  private active?: Promise<boolean>;
  private queued?: T;
  private enabled = false;
  private removing = false;

  constructor(private run: (input: T, cancelled: () => boolean) => Promise<boolean>) {}

  enable(on: boolean) {
    this.enabled = on;
    if (!on) {
      this.generation++;
      this.queued = undefined;
    }
  }

  sync(input: T): Promise<boolean> {
    if (!this.enabled || this.removing) return Promise.resolve(false);
    this.queued = input;
    if (!this.active) {
      this.active = this.drain();
    }
    return this.active;
  }

  private async drain() {
    await Promise.resolve();
    let ok = false;
    try {
      while (this.queued !== undefined) {
        const input = this.queued;
        this.queued = undefined;
        const generation = this.generation;
        ok = await this.run(input, () => generation !== this.generation);
      }
      return ok;
    } finally {
      this.active = undefined;
    }
  }

  async remove<R>(work: () => Promise<R>) {
    if (this.removing) throw Error('Removal already in progress');
    this.removing = true;
    this.enable(false);
    try {
      await this.active;
      return await work();
    } finally {
      this.removing = false;
    }
  }
}
