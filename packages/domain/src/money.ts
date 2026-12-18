import Decimal from 'decimal.js';

export { Decimal };
export type Money = Decimal;

export function money(v: string | number | Decimal): Decimal {
  return new Decimal(v);
}

export function roundMoney(d: Decimal): Decimal {
  return d.toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
}

export function sum(values: Decimal[]): Decimal {
  return values.reduce((acc, v) => acc.plus(v), new Decimal(0));
}
