import { ContractBase, ContractEvent } from '../contract-state';
import { IsoDate } from '../dates';
import { LpuPrice } from '../lpu';
import type { CategoryRules } from '../rules/category-rules';

export interface Measurement {
  bulletinId: string;
  item: string;
  executionDate: IsoDate;
  approvalDate: IsoDate;
  quantity: string;
  slaPct: string;
}

export type MovementType = 'INVOICE' | 'REVERSAL';

export interface FinancialMovement {
  id: string;
  miroDocNumber: string;
  bulletinRefId: string | null;
  type: MovementType;
  issueDate: IsoDate;
  quantity: string;
  unitPrice: string;
  totalAmount: string;
}

export type ExceptionType =
  | 'PRICE_MISMATCH'
  | 'QUANTITY_EXCEEDED'
  | 'OUT_OF_TERM'
  | 'DURING_SUSPENSION'
  | 'AFTER_TERMINATION'
  | 'CEILING_EXCEEDED'
  | 'INVOICE_WITHOUT_BULLETIN'
  | 'DUPLICATE_BILLING'
  | 'SLA_DEFLATOR_NOT_APPLIED'
  | 'TOTAL_AMOUNT_MISMATCH'
  | 'EXCESS_REVERSAL';

export type Severity = 'HIGH' | 'MEDIUM' | 'LOW';

export interface CalcStep {
  description: string;
  value: string;
  source?: string;
}

export interface Finding {
  type: ExceptionType;
  key: string;
  severity: Severity;
  servicePeriod: IsoDate | null;
  bulletinId: string | null;
  miroDocNumber: string | null;
  impactAmount: string;
  contractVersion: number | null;
  eventIds?: string[];
  calcMemory: CalcStep[];
}

export interface AuditInput {
  base: ContractBase;
  events: ContractEvent[];
  prices: LpuPrice[];
  measurements: Measurement[];
  movements: FinancialMovement[];
  rules: CategoryRules;
}

export type AuditCheck = (input: AuditInput) => Finding[];
