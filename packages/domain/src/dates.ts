export type IsoDate = string;

export class InvalidDateError extends Error {
  constructor(public readonly input: string) {
    super(`Data inválida: "${input}" (esperado DD/MM/YYYY)`);
    this.name = 'InvalidDateError';
  }
}

const BR_DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function daysInMonth(y: number, m: number): number {
  return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

function build(y: number, m: number, d: number, input: string): IsoDate {
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) throw new InvalidDateError(input);
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseBrDate(input: string): IsoDate {
  const match = BR_DATE.exec((input ?? '').trim());
  if (!match) throw new InvalidDateError(input);
  return build(Number(match[3]), Number(match[2]), Number(match[1]), input);
}

export function parseIsoDate(input: string): IsoDate {
  const match = ISO_DATE.exec((input ?? '').trim());
  if (!match) throw new InvalidDateError(input);
  return build(Number(match[1]), Number(match[2]), Number(match[3]), input);
}

export function isWithin(d: IsoDate, start: IsoDate, end: IsoDate | null): boolean {
  return d >= start && (end === null || d <= end);
}

export function maxDate(a: IsoDate, b: IsoDate): IsoDate {
  return a >= b ? a : b;
}
