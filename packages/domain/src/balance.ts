import { FinancialMovement } from './audit/types';
import { Decimal, money, sum } from './money';

export interface Balance {
  ceiling: Decimal;
  invoiced: Decimal;
  reversed: Decimal;
  consumed: Decimal;
  balance: Decimal;
}

export function signedAmount(m: FinancialMovement): Decimal {
  const v = money(m.totalAmount);
  return m.type === 'REVERSAL' ? v.negated() : v;
}

export function computeBalance(ceiling: Decimal, movements: FinancialMovement[]): Balance {
  const invoiced = sum(movements.filter((m) => m.type === 'INVOICE').map((m) => money(m.totalAmount)));
  const reversed = sum(movements.filter((m) => m.type === 'REVERSAL').map((m) => money(m.totalAmount)));
  const consumed = invoiced.minus(reversed);
  return { ceiling, invoiced, reversed, consumed, balance: ceiling.minus(consumed) };
}
