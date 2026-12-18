import { CircuitBreaker, CircuitOpenError } from './circuit-breaker';

describe('CircuitBreaker', () => {
  let now = 0;
  const clock = () => now;
  const fail = () => Promise.reject(new Error('boom'));

  beforeEach(() => {
    now = 0;
  });

  it('opens after 3 consecutive failures and does not call the function while open', async () => {
    const cb = new CircuitBreaker({ failureThreshold: 3, resetTimeoutMs: 30000, now: clock });
    for (let i = 0; i < 3; i++) await expect(cb.exec(fail)).rejects.toThrow('boom');
    expect(cb.state).toBe('OPEN');
    const fn = jest.fn().mockResolvedValue('ok');
    await expect(cb.exec(fn)).rejects.toBeInstanceOf(CircuitOpenError);
    expect(fn).not.toHaveBeenCalled();
  });

  it('after the reset timeout goes to HALF_OPEN and closes on success', async () => {
    const cb = new CircuitBreaker({ failureThreshold: 3, resetTimeoutMs: 30000, now: clock });
    for (let i = 0; i < 3; i++) await expect(cb.exec(fail)).rejects.toThrow();
    now = 30001;
    expect(cb.state).toBe('HALF_OPEN');
    await expect(cb.exec(async () => 'ok')).resolves.toBe('ok');
    expect(cb.state).toBe('CLOSED');
  });

  it('a failure in HALF_OPEN reopens immediately', async () => {
    const cb = new CircuitBreaker({ failureThreshold: 3, resetTimeoutMs: 1000, now: clock });
    for (let i = 0; i < 3; i++) await expect(cb.exec(fail)).rejects.toThrow();
    now = 1001;
    await expect(cb.exec(fail)).rejects.toThrow('boom');
    expect(cb.state).toBe('OPEN');
  });

  it('a success resets the failure count', async () => {
    const cb = new CircuitBreaker({ failureThreshold: 3, resetTimeoutMs: 1000, now: clock });
    await expect(cb.exec(fail)).rejects.toThrow();
    await expect(cb.exec(fail)).rejects.toThrow();
    await cb.exec(async () => 'ok');
    await expect(cb.exec(fail)).rejects.toThrow();
    expect(cb.state).toBe('CLOSED');
  });
});
