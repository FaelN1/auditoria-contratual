import { AiProvider } from './ai-provider';
import { CircuitBreaker } from './circuit-breaker';
import { ResilientAiProvider } from './resilient.provider';

const abortingProvider: AiProvider = {
  name: 'x',
  extractLegalEvents: () => Promise.reject(new Error('n/a')),
  // eslint-disable-next-line require-yield
  streamNotificationDraft: async function* () {
    throw new DOMException('This operation was aborted', 'AbortError');
  },
  // eslint-disable-next-line require-yield
  streamAnswer: async function* () {
    throw new DOMException('This operation was aborted', 'AbortError');
  },
};

async function drain(it: AsyncIterable<string>) {
  try {
    for await (const _ of it) void _;
  } catch {
  }
}

describe('ResilientAiProvider', () => {
  it('a client cancelling the stream does not count as a provider failure (breaker stays closed)', async () => {
    const breaker = new CircuitBreaker({ failureThreshold: 3 });
    const ai = new ResilientAiProvider(abortingProvider, breaker, 1000);
    const ctrl = new AbortController();
    ctrl.abort();
    for (let i = 0; i < 5; i++) await drain(ai.streamNotificationDraft({} as never, ctrl.signal));
    expect(breaker.state).toBe('CLOSED');
  });

  it('an AbortError even without an aborted signal (SDK) does not open the breaker', async () => {
    const breaker = new CircuitBreaker({ failureThreshold: 3 });
    const ai = new ResilientAiProvider(abortingProvider, breaker, 1000);
    for (let i = 0; i < 5; i++) await drain(ai.streamAnswer({} as never));
    expect(breaker.state).toBe('CLOSED');
  });
});
