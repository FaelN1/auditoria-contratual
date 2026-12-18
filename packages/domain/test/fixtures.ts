import { AuditInput, FinancialMovement, Measurement } from '../src/audit/types';
import { ContractBase } from '../src/contract-state';
import { LpuPrice } from '../src/lpu';
import { money } from '../src/money';
import { DefaultCategoryRules } from '../src/rules/default.rules';

export const base: ContractBase = {
  contractCode: 'CT-T',
  category: 'MANUTENCAO',
  region: 'SUDESTE',
  startDate: '2026-01-01',
  originalEndDate: '2026-12-31',
  initialCeiling: '100000',
};

export const prices: LpuPrice[] = [
  { seqId: 1, item: 'ITM-01', unitPrice: '100', validFrom: '2026-01-01', validTo: null, amendmentNumber: 1 },
  { seqId: 2, item: 'ITM-01', unitPrice: '110', validFrom: '2026-06-01', validTo: null, amendmentNumber: 2 },
];

export function meas(bulletinId: string, executionDate: string, over: Partial<Measurement> = {}): Measurement {
  return { bulletinId, item: 'ITM-01', executionDate, approvalDate: executionDate, quantity: '10', slaPct: '100', ...over };
}

let seq = 0;
export function mov(
  bulletinRefId: string | null,
  quantity: string,
  unitPrice: string,
  over: Partial<FinancialMovement> = {},
): FinancialMovement {
  seq += 1;
  return {
    id: `m${seq}`,
    miroDocNumber: `MIRO-${seq}`,
    bulletinRefId,
    type: 'INVOICE',
    issueDate: '2026-12-01',
    quantity,
    unitPrice,
    totalAmount: money(quantity).times(unitPrice).toFixed(2),
    ...over,
  };
}

export function input(over: Partial<AuditInput>): AuditInput {
  return { base, events: [], prices, measurements: [], movements: [], rules: new DefaultCategoryRules(), ...over };
}
