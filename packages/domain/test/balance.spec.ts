import { computeBalance, signedAmount } from '../src/balance';
import { auditContract } from '../src/audit/audit-contract';
import { money } from '../src/money';
import { input, mov } from './fixtures';

describe('computeBalance', () => {
  it('a reversal (positive in the source) reduces the consumed amount', () => {
    const b = computeBalance(money(1000), [
      mov('B1', '6', '100'),
      mov('B1', '1', '100', { type: 'REVERSAL' }),
      mov('B1', '3', '100'),
    ]);
    expect(b.invoiced.eq(900)).toBe(true);
    expect(b.reversed.eq(100)).toBe(true);
    expect(b.consumed.eq(800)).toBe(true);
    expect(b.balance.eq(200)).toBe(true);
  });

  it('signedAmount: a reversal becomes negative', () => {
    expect(signedAmount(mov('B1', '1', '50', { type: 'REVERSAL' })).eq(-50)).toBe(true);
  });

  it('a reversal without a matching invoice does not break the calculation', () => {
    const lone = mov('B9', '1', '50', { type: 'REVERSAL' });
    const b = computeBalance(money(1000), [lone]);
    expect(b.consumed.eq(-50)).toBe(true);
    expect(b.balance.eq(1050)).toBe(true);
    expect(() => auditContract(input({ movements: [lone] }))).not.toThrow();
  });
});
