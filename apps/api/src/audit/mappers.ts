import {
  AuditInput,
  CategoryRules,
  ContractBase,
  ContractEvent as DomainContractEvent,
  ContractEventType,
  FinancialMovement as DomainFinancialMovement,
  LpuPrice as DomainLpuPrice,
  Measurement as DomainMeasurement,
  MovementType,
} from '@dt/domain';
import { Contract, ContractEvent, FinancialMovement, LpuPrice, Measurement } from '@prisma/client';

export function toBase(c: Contract): ContractBase {
  return {
    contractCode: c.contractCode,
    category: c.category,
    region: c.region,
    startDate: c.startDate,
    originalEndDate: c.originalEndDate,
    initialCeiling: c.initialCeiling.toString(),
  };
}

export function toEvent(e: ContractEvent): DomainContractEvent {
  return {
    id: e.id,
    type: e.type as ContractEventType,
    effectiveDate: e.effectiveDate,
    endDate: e.endDate,
    amount: e.amount?.toString() ?? null,
    description: e.description ?? undefined,
  };
}

export function toPrice(p: LpuPrice): DomainLpuPrice {
  return {
    seqId: p.sourceSeqId,
    item: p.item,
    unitPrice: p.unitPrice.toString(),
    validFrom: p.validFrom,
    validTo: p.validTo,
    amendmentNumber: p.amendmentNumber,
  };
}

export function toMeasurement(m: Measurement): DomainMeasurement {
  return {
    bulletinId: m.bulletinId,
    item: m.item,
    executionDate: m.executionDate,
    approvalDate: m.approvalDate,
    quantity: m.quantity.toString(),
    slaPct: m.slaPct.toString(),
  };
}

export function toMovement(m: FinancialMovement): DomainFinancialMovement {
  return {
    id: m.id,
    miroDocNumber: m.miroDocNumber,
    bulletinRefId: m.bulletinRefId,
    type: m.type as MovementType,
    issueDate: m.issueDate,
    quantity: m.quantity.toString(),
    unitPrice: m.unitPrice.toString(),
    totalAmount: m.totalAmount.toString(),
  };
}

export type FullContract = Contract & {
  events: ContractEvent[];
  prices: LpuPrice[];
  measurements: Measurement[];
  movements: FinancialMovement[];
};

export function toDomainInput(c: FullContract, rules: CategoryRules): AuditInput {
  return {
    base: toBase(c),
    events: c.events.filter((e) => e.status === 'APPROVED').map(toEvent),
    prices: c.prices.map(toPrice),
    measurements: c.measurements.map(toMeasurement),
    movements: c.movements.map(toMovement),
    rules,
  };
}
