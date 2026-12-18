import { logger } from '../common/logger';
import { AiProvider, AskContext, DraftContext, ExtractionOutput, OnUsage } from './ai-provider';
import { CircuitBreaker } from './circuit-breaker';

class TimeoutError extends Error {
  constructor(ms: number) {
    super(`AI timeout exceeded (${ms} ms)`);
    this.name = 'TimeoutError';
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: NodeJS.Timeout;
  return Promise.race([p, new Promise<T>((_, rej) => (t = setTimeout(() => rej(new TimeoutError(ms)), ms)))]).finally(() =>
    clearTimeout(t),
  );
}

export class ResilientAiProvider implements AiProvider {
  constructor(
    private readonly inner: AiProvider,
    private readonly breaker: CircuitBreaker,
    private readonly timeoutMs: number,
  ) {}

  get name(): string {
    return this.inner.name;
  }

  get breakerState() {
    return this.breaker.state;
  }

  extractLegalEvents(doc: { contractCode: string; text: string }): Promise<ExtractionOutput> {
    return this.breaker.exec(() => withTimeout(this.inner.extractLegalEvents(doc), this.timeoutMs)).catch((e) => {
      logger.warn({ err: (e as Error).message, breaker: this.breaker.state }, 'AI extraction failed');
      throw e;
    });
  }

  private static isAbort(e: unknown, signal?: AbortSignal): boolean {
    const err = e as Error | undefined;
    return Boolean(signal?.aborted) || err?.name === 'AbortError' || err?.message === 'aborted';
  }

  private async *guard(make: () => AsyncIterable<string>, signal?: AbortSignal): AsyncIterable<string> {
    this.breaker.assertCanPass();
    try {
      for await (const chunk of make()) yield chunk;
      this.breaker.recordSuccess();
    } catch (e) {
      if (!ResilientAiProvider.isAbort(e, signal)) this.breaker.recordFailure();
      throw e;
    }
  }

  streamNotificationDraft(ctx: DraftContext, signal?: AbortSignal, onUsage?: OnUsage): AsyncIterable<string> {
    return this.guard(() => this.inner.streamNotificationDraft(ctx, signal, onUsage), signal);
  }

  streamAnswer(ctx: AskContext, signal?: AbortSignal, onUsage?: OnUsage): AsyncIterable<string> {
    return this.guard(() => this.inner.streamAnswer(ctx, signal, onUsage), signal);
  }
}
