/**
 * Minimal Phaser mock for unit testing.
 * Only implements the EventEmitter used throughout our systems.
 */
export class MockEventEmitter {
  private listeners: Map<string, ((...args: unknown[]) => void)[]> = new Map();

  on(event: string, fn: (...args: unknown[]) => void): this {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event)!.push(fn);
    return this;
  }

  emit(event: string, ...args: unknown[]): boolean {
    const fns = this.listeners.get(event);
    if (fns) {
      for (const fn of fns) fn(...args);
      return true;
    }
    return false;
  }

  off(event: string, fn: (...args: unknown[]) => void): this {
    const fns = this.listeners.get(event);
    if (fns) {
      const idx = fns.indexOf(fn);
      if (idx !== -1) fns.splice(idx, 1);
    }
    return this;
  }

  removeAllListeners(): this {
    this.listeners.clear();
    return this;
  }
}

/**
 * Create a mock event emitter typed as Phaser.Events.EventEmitter.
 * The cast is safe because our systems only use on/emit/off.
 */
export function createMockEventEmitter(): Phaser.Events.EventEmitter {
  return new MockEventEmitter() as unknown as Phaser.Events.EventEmitter;
}
