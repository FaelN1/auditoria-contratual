export class CircuitOpenError extends Error {
  constructor() {
    super('Circuit breaker open: AI integration temporarily suspended');
    this.name = 'CircuitOpenError';
  }
}

export type BreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface BreakerOptions {
  failureThreshold?: number;
  resetTimeoutMs?: number;
  now?: () => number;
}

export class CircuitBreaker {
  private failures = 0;
  private openedAt: number | null = null;
  private readonly threshold: number;
  private readonly resetMs: number;
  private readonly now: () => number;

  constructor(opts: BreakerOptions = {}) {
    this.threshold = opts.failureThreshold ?? 3;
    this.resetMs = opts.resetTimeoutMs ?? 30000;
    this.now = opts.now ?? Date.now;
  }

  get state(): BreakerState {
    if (this.openedAt === null) return 'CLOSED';
    return this.now() - this.openedAt > this.resetMs ? 'HALF_OPEN' : 'OPEN';
  }

  assertCanPass(): void {
    if (this.state === 'OPEN') throw new CircuitOpenError();
  }

  recordSuccess(): void {
    this.failures = 0;
    this.openedAt = null;
  }

  recordFailure(): void {
    if (this.state === 'HALF_OPEN') {
      this.openedAt = this.now();
      return;
    }
    this.failures += 1;
    if (this.failures >= this.threshold) this.openedAt = this.now();
  }

  async exec<T>(fn: () => Promise<T>): Promise<T> {
    this.assertCanPass();
    try {
      const r = await fn();
      this.recordSuccess();
      return r;
    } catch (e) {
      this.recordFailure();
      throw e;
    }
  }
}
