import { money, roundMoney } from '../src/money';

describe('money', () => {
  it("rounds half to even (banker's rounding)", () => {
    expect(roundMoney(money('0.125')).toFixed(2)).toBe('0.12');
    expect(roundMoney(money('0.135')).toFixed(2)).toBe('0.14');
  });
  it('has no floating point error', () => {
    expect(money('0.1').plus('0.2').eq('0.3')).toBe(true);
  });
});
