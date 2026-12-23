// AI-generated (Claude)
import { serialQueue } from '@/lib/serial';

/** `editing`: a shared dive is in the editor, which adds it or not. */
export type Delivery = 'success' | 'editing' | 'cancelled' | 'failed';

// The OS can deliver the launch URL twice. Hold it until the user's decision
// and the operation have both completed. Reusing the same name later is valid.
export class IncomingFiles {
  private enqueue = serialQueue();
  private pending = new Set<string>();

  async offer(uri: string, process: (uri: string) => Promise<Delivery>) {
    if (this.pending.has(uri)) return;
    this.pending.add(uri);
    try {
      return await this.enqueue(() => process(uri));
    } finally {
      this.pending.delete(uri);
    }
  }
}
