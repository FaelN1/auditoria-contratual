import { ContractEvent, Prisma } from '@prisma/client';
import { ExtractedEvent } from '../ai-provider';
import { sameEvent } from './dedupe';

const sap = (over: Partial<ContractEvent>): ContractEvent =>
  ({
    id: 'x',
    contractId: 'c',
    type: 'VALUE_AMENDMENT',
    effectiveDate: '2026-03-01',
    endDate: null,
    amount: new Prisma.Decimal('2000'),
    source: 'SAP',
    status: 'APPROVED',
    ...over,
  }) as ContractEvent;

const extracted = (over: Partial<ExtractedEvent>): ExtractedEvent => ({
  type: 'VALUE_AMENDMENT',
  effectiveDate: '2026-04-15',
  endDate: null,
  amount: null,
  literalClause: 'x'.repeat(10),
  confidence: 0.9,
  ...over,
});

describe('sameEvent', () => {
  it('a GED value amendment with the exact date is the same amendment already recorded by SAP (same amount)', () => {
    expect(sameEvent(sap({}), extracted({ amount: '2000.00' }))).toBe(true);
  });

  it('a value amendment with a different amount is not deduplicated', () => {
    expect(sameEvent(sap({}), extracted({ amount: '500' }))).toBe(false);
  });

  it('suspension compares the interval', () => {
    const s = sap({ type: 'SUSPENSION', effectiveDate: '2026-03-01', endDate: '2026-03-31', amount: null });
    expect(sameEvent(s, extracted({ type: 'SUSPENSION', effectiveDate: '2026-03-01', endDate: '2026-03-31', confidence: 1 }))).toBe(true);
    expect(sameEvent(s, extracted({ type: 'SUSPENSION', effectiveDate: '2026-03-01', endDate: '2026-04-30', confidence: 1 }))).toBe(false);
  });
});
