// AI-generated (Claude)
export class ScanPermission {
  private requestId = 0;

  cancel() {
    this.requestId++;
  }

  async request(ask: () => Promise<boolean>, start: (granted: boolean) => void, failed: (error: unknown) => void) {
    const id = ++this.requestId;
    try {
      const granted = await ask();
      if (id === this.requestId) start(granted);
    } catch (error) {
      if (id === this.requestId) failed(error);
    }
  }
}
