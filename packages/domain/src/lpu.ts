import { IsoDate } from './dates';

export interface LpuPrice {
  seqId: number;
  item: string;
  unitPrice: string;
  validFrom: IsoDate;
  validTo: IsoDate | null;
  amendmentNumber: number | null;
}

export function resolveUnitPrice(prices: LpuPrice[], item: string, servicePeriod: IsoDate): LpuPrice | null {
  const candidates = prices.filter(
    (p) =>
      p.item === item &&
      p.validFrom <= servicePeriod &&
      (p.validTo === null || p.validTo >= servicePeriod),
  );
  if (!candidates.length) return null;
  return candidates.reduce((best, p) => {
    const cmp =
      p.validFrom.localeCompare(best.validFrom) ||
      (p.amendmentNumber ?? -1) - (best.amendmentNumber ?? -1) ||
      p.seqId - best.seqId;
    return cmp > 0 ? p : best;
  });
}
