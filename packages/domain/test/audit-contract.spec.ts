import { auditContract } from '../src/audit/audit-contract';
import { AuditCheck, Finding } from '../src/audit/types';
import { ContractEvent } from '../src/contract-state';
import { CleaningRules } from '../src/rules/cleaning.rules';
import { DefaultCategoryRules } from '../src/rules/default.rules';
import { base, input, meas, mov, prices } from './fixtures';

const types = (fs: Finding[]) => fs.map((f) => f.type).sort();
const find = (fs: Finding[], type: string) => fs.find((f) => f.type === type)!;

describe('auditContract', () => {
  it('price adjustment: service executed before the adjustment and billed at the new price', () => {
    const fs = auditContract(
      input({
        measurements: [meas('BM-1', '2026-05-20', { approvalDate: '2026-06-10' })],
        movements: [mov('BM-1', '10', '110')],
      }),
    );
    expect(types(fs)).toEqual(['PRICE_MISMATCH']);
    expect(fs[0].key).toBe('PRICE_MISMATCH:BM-1');
    expect(fs[0].impactAmount).toBe('100.00');
    expect(fs[0].servicePeriod).toBe('2026-05-20');
    expect(fs[0].calcMemory.some((s) => s.source?.includes('id_seq=1'))).toBe(true);
  });

  it('retroactive adjustment: an amendment registered later with an earlier start makes the old charge lower', () => {
    const retro = [prices[0], { ...prices[1], validFrom: '2026-04-01' }];
    const fs = auditContract(
      input({ prices: retro, measurements: [meas('BM-2', '2026-05-10')], movements: [mov('BM-2', '10', '100')] }),
    );
    expect(types(fs)).toEqual(['PRICE_MISMATCH']);
    expect(fs[0].impactAmount).toBe('-100.00');
  });

  it('suspension: service executed during the suspended period', () => {
    const susp: ContractEvent = { id: 's1', type: 'SUSPENSION', effectiveDate: '2026-03-01', endDate: '2026-03-31' };
    const fs = auditContract(
      input({ events: [susp], measurements: [meas('BM-3', '2026-03-15')], movements: [mov('BM-3', '10', '100')] }),
    );
    expect(types(fs)).toEqual(['DURING_SUSPENSION']);
    expect(fs[0].impactAmount).toBe('1000.00');
  });

  it('termination with residual: an invoice after the cutoff for service before the cutoff is valid', () => {
    const term: ContractEvent = { id: 'e1', type: 'TERMINATION', effectiveDate: '2026-09-30' };
    const fs = auditContract(
      input({
        events: [term],
        measurements: [meas('BM-A', '2026-09-20'), meas('BM-B', '2026-10-05')],
        movements: [
          mov('BM-A', '10', '110', { issueDate: '2026-10-15' }),
          mov('BM-B', '10', '110', { issueDate: '2026-10-20' }),
        ],
      }),
    );
    expect(types(fs)).toEqual(['AFTER_TERMINATION']);
    expect(fs[0].key).toBe('AFTER_TERMINATION:BM-B');
  });

  it('extension without added funds: service in the extended period produces no finding', () => {
    const short = { ...base, originalEndDate: '2026-06-30' };
    const ext: ContractEvent = { id: 'p1', type: 'EXTENSION', effectiveDate: '2026-06-15', endDate: '2026-12-31' };
    const fs = auditContract(
      input({ base: short, events: [ext], measurements: [meas('BM-4', '2026-08-10')], movements: [mov('BM-4', '10', '110')] }),
    );
    expect(fs).toEqual([]);
  });

  it('without an extension, the same service is out of term', () => {
    const short = { ...base, originalEndDate: '2026-06-30' };
    const fs = auditContract(
      input({ base: short, measurements: [meas('BM-4', '2026-08-10')], movements: [mov('BM-4', '10', '110')] }),
    );
    expect(types(fs)).toEqual(['OUT_OF_TERM']);
  });

  it('a reversal followed by re-invoicing is not duplication', () => {
    const fs = auditContract(
      input({
        measurements: [meas('BM-5', '2026-02-10', { quantity: '50' })],
        movements: [
          mov('BM-5', '50', '100'),
          mov('BM-5', '50', '100', { type: 'REVERSAL' }),
          mov('BM-5', '50', '100'),
        ],
      }),
    );
    expect(fs).toEqual([]);
  });

  it('a reversal correcting a wrong-price charge: no net mismatch', () => {
    const fs = auditContract(
      input({
        measurements: [meas('BM-5b', '2026-02-10')],
        movements: [
          mov('BM-5b', '10', '120'),
          mov('BM-5b', '10', '120', { type: 'REVERSAL' }),
          mov('BM-5b', '10', '100'),
        ],
      }),
    );
    expect(fs).toEqual([]);
  });

  it('two invoices for the same bulletin without a reversal is duplication', () => {
    const fs = auditContract(
      input({
        measurements: [meas('BM-6', '2026-02-10')],
        movements: [mov('BM-6', '10', '100'), mov('BM-6', '10', '100')],
      }),
    );
    expect(types(fs)).toContain('DUPLICATE_BILLING');
    expect(find(fs, 'DUPLICATE_BILLING').impactAmount).toBe('1000.00');
  });

  it('SLA below target without the deflator applied', () => {
    const fs = auditContract(
      input({ measurements: [meas('BM-7', '2026-02-10', { slaPct: '95' })], movements: [mov('BM-7', '10', '100')] }),
    );
    expect(types(fs)).toEqual(['SLA_DEFLATOR_NOT_APPLIED']);
    expect(fs[0].impactAmount).toBe('30.00');
  });

  it('SLA with the deflator applied to the total amount produces no finding', () => {
    const fs = auditContract(
      input({
        measurements: [meas('BM-7b', '2026-02-10', { slaPct: '95' })],
        movements: [mov('BM-7b', '10', '100', { totalAmount: '970.00' })],
      }),
    );
    expect(fs).toEqual([]);
  });

  it('the same SLA under LIMPEZA (95% target) produces no finding', () => {
    const fs = auditContract(
      input({
        rules: new CleaningRules(),
        measurements: [meas('BM-7', '2026-02-10', { slaPct: '95' })],
        movements: [mov('BM-7', '10', '100')],
      }),
    );
    expect(fs).toEqual([]);
  });

  it('invoiced quantity greater than the measured one', () => {
    const fs = auditContract(
      input({ measurements: [meas('BM-8', '2026-02-10')], movements: [mov('BM-8', '12', '100')] }),
    );
    expect(types(fs)).toEqual(['QUANTITY_EXCEEDED']);
    expect(fs[0].impactAmount).toBe('200.00');
  });

  it('an invoice without a bulletin (or with an unknown bulletin) stays pending reconciliation', () => {
    const fs = auditContract(
      input({
        movements: [
          mov(null, '5', '100', { miroDocNumber: 'MIRO-X' }),
          mov(null, '5', '100', { miroDocNumber: 'MIRO-X' }),
          mov('BM-NAO-EXISTE', '1', '100', { miroDocNumber: 'MIRO-Y' }),
        ],
      }),
    );
    expect(fs.map((f) => f.key).sort()).toEqual(['INVOICE_WITHOUT_BULLETIN:MIRO-X', 'INVOICE_WITHOUT_BULLETIN:MIRO-Y']);
    expect(find(fs, 'INVOICE_WITHOUT_BULLETIN').severity).toBe('LOW');
  });

  it('ceiling exceeded takes value amendments into account', () => {
    const fs = auditContract(
      input({
        base: { ...base, initialCeiling: '10000' },
        events: [{ id: 'a1', type: 'VALUE_AMENDMENT', effectiveDate: '2026-03-01', amount: '2000' }],
        measurements: [meas('BM-9', '2026-02-10', { quantity: '130' })],
        movements: [mov('BM-9', '130', '100')],
      }),
    );
    expect(types(fs)).toEqual(['CEILING_EXCEEDED']);
    expect(fs[0].key).toBe('CEILING_EXCEEDED:CT-T');
    expect(fs[0].impactAmount).toBe('1000.00');
  });

  it('is deterministic regardless of movement order', () => {
    const movements = [mov('BM-6', '10', '110'), mov('BM-6', '10', '100'), mov(null, '1', '1'), mov('BM-1', '12', '100')];
    const measurements = [meas('BM-6', '2026-02-10'), meas('BM-1', '2026-07-01', { slaPct: '90' })];
    const a = auditContract(input({ measurements, movements }));
    const b = auditContract(input({ measurements: [...measurements].reverse(), movements: [...movements].reverse() }));
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(0);
  });

  it('a reversal larger than the invoice on the bulletin does not pass silently', () => {
    const fs = auditContract(
      input({
        measurements: [meas('BM-E1', '2026-02-10')],
        movements: [mov('BM-E1', '1', '100'), mov('BM-E1', '10', '100', { type: 'REVERSAL' })],
      }),
    );
    expect(types(fs)).toEqual(['EXCESS_REVERSAL']);
    expect(fs[0].impactAmount).toBe('-900.00');
  });

  it('a reversal without an invoice on a known bulletin is also flagged', () => {
    const fs = auditContract(
      input({ measurements: [meas('BM-E2', '2026-02-10')], movements: [mov('BM-E2', '5', '100', { type: 'REVERSAL' })] }),
    );
    expect(types(fs)).toEqual(['EXCESS_REVERSAL']);
  });

  it('a total amount above quantity × price is detected even with the SLA met', () => {
    const fs = auditContract(
      input({ measurements: [meas('BM-T1', '2026-02-10')], movements: [mov('BM-T1', '10', '100', { totalAmount: '1500.00' })] }),
    );
    expect(types(fs)).toEqual(['TOTAL_AMOUNT_MISMATCH']);
    expect(fs[0].impactAmount).toBe('500.00');
  });

  it('partial billing in two invoices within the measured quantity is not duplication', () => {
    const fs = auditContract(
      input({ measurements: [meas('BM-P1', '2026-02-10')], movements: [mov('BM-P1', '5', '100'), mov('BM-P1', '5', '100')] }),
    );
    expect(fs).toEqual([]);
  });

  it('duplication is not also counted as quantity exceeded', () => {
    const fs = auditContract(
      input({ measurements: [meas('BM-D1', '2026-02-10')], movements: [mov('BM-D1', '10', '100'), mov('BM-D1', '10', '100')] }),
    );
    expect(types(fs)).toEqual(['DUPLICATE_BILLING']);
  });

  it('category rules can add checks without changing the core', () => {
    const extra: AuditCheck = (inp) => [
      {
        type: 'QUANTITY_EXCEEDED',
        key: `CUSTOM:${inp.base.contractCode}`,
        severity: 'LOW',
        servicePeriod: null,
        bulletinId: null,
        miroDocNumber: null,
        impactAmount: '0.00',
        contractVersion: null,
        calcMemory: [{ description: 'regra da categoria', value: 'ok' }],
      },
    ];
    class CustomRules extends DefaultCategoryRules {
      readonly category = 'CUSTOM';
      readonly extraChecks = [extra];
    }
    const fs = auditContract(input({ rules: new CustomRules() }));
    expect(fs.map((f) => f.key)).toEqual(['CUSTOM:CT-T']);
  });
});
