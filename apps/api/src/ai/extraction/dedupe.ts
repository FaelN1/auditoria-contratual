import { ContractEvent, Prisma } from '@prisma/client';
import { ExtractedEvent } from '../ai-provider';

const sameAmount = (x: ContractEvent, e: ExtractedEvent) =>
  (x.amount?.toString() ?? null) === (e.amount === null ? null : new Prisma.Decimal(e.amount).toString());

export function sameEvent(x: ContractEvent, e: ExtractedEvent): boolean {
  if (x.type !== e.type) return false;
  if (e.type === 'EXTENSION') return x.endDate === e.endDate;
  if (e.type === 'VALUE_AMENDMENT') return sameAmount(x, e);
  return x.effectiveDate === e.effectiveDate && (x.endDate ?? null) === (e.endDate ?? null) && sameAmount(x, e);
}
