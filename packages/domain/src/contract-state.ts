import { IsoDate, isWithin } from './dates';
import { Decimal, money } from './money';

export type ContractEventType = 'VALUE_AMENDMENT' | 'EXTENSION' | 'SUSPENSION' | 'TERMINATION' | 'PRICE_ADJUSTMENT';

export interface ContractEvent {
  id: string;
  type: ContractEventType;
  effectiveDate: IsoDate;
  endDate?: IsoDate | null;
  amount?: string | null;
  description?: string;
}

export interface ContractBase {
  contractCode: string;
  category: string;
  region: string;
  startDate: IsoDate;
  originalEndDate: IsoDate;
  initialCeiling: string;
}

export type ContractStatus = 'NOT_STARTED' | 'ACTIVE' | 'SUSPENDED' | 'TERMINATED' | 'OUT_OF_TERM';

export interface ContractState {
  servicePeriod: IsoDate;
  status: ContractStatus;
  currentEndDate: IsoDate;
  cutoffDate: IsoDate | null;
  activeSuspension: ContractEvent | null;
  ceiling: Decimal;
  version: number;
  appliedEvents: ContractEvent[];
}

function byEffect(a: ContractEvent, b: ContractEvent): number {
  return a.effectiveDate.localeCompare(b.effectiveDate) || a.id.localeCompare(b.id);
}

function latest(events: ContractEvent[], type: ContractEventType): ContractEvent | null {
  const ofType = events
    .filter((e) => e.type === type)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate) || (a.endDate ?? '').localeCompare(b.endDate ?? '') || a.id.localeCompare(b.id));
  return ofType.length ? ofType[ofType.length - 1] : null;
}

export function resolveContractState(
  base: ContractBase,
  events: ContractEvent[],
  servicePeriod: IsoDate,
): ContractState {
  const extension = latest(events, 'EXTENSION');
  const termination = latest(events, 'TERMINATION');
  const currentEndDate = extension?.endDate ?? base.originalEndDate;
  const cutoffDate = termination?.effectiveDate ?? null;

  const ceiling = events
    .filter((e) => e.type === 'VALUE_AMENDMENT' && e.amount)
    .reduce((acc, e) => acc.plus(money(e.amount as string)), money(base.initialCeiling));

  const activeSuspension =
    events
      .filter((e) => e.type === 'SUSPENSION')
      .sort(byEffect)
      .find((e) => isWithin(servicePeriod, e.effectiveDate, e.endDate ?? null)) ?? null;

  let status: ContractStatus;
  if (servicePeriod < base.startDate) status = 'NOT_STARTED';
  else if (cutoffDate && servicePeriod > cutoffDate) status = 'TERMINATED';
  else if (servicePeriod > currentEndDate) status = 'OUT_OF_TERM';
  else if (activeSuspension) status = 'SUSPENDED';
  else status = 'ACTIVE';

  const appliedEvents = events.filter((e) => e.effectiveDate <= servicePeriod).sort(byEffect);

  return {
    servicePeriod,
    status,
    currentEndDate,
    cutoffDate,
    activeSuspension,
    ceiling,
    version: 1 + appliedEvents.length,
    appliedEvents,
  };
}
