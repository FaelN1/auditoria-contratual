import { LpuPrice, resolveUnitPrice } from '../src/lpu';

const p = (over: Partial<LpuPrice>): LpuPrice => ({
  seqId: 1,
  item: 'ITM-01',
  unitPrice: '100',
  validFrom: '2026-01-01',
  validTo: null,
  amendmentNumber: null,
  ...over,
});

describe('resolveUnitPrice', () => {
  const adjustment = [
    p({ seqId: 1, unitPrice: '100', amendmentNumber: 1 }),
    p({ seqId: 2, unitPrice: '110', validFrom: '2026-06-01', amendmentNumber: 2 }),
  ];

  it('uses the previous price when the service period is before the adjustment, even with a NULL end', () => {
    expect(resolveUnitPrice(adjustment, 'ITM-01', '2026-05-31')?.unitPrice).toBe('100');
  });

  it('uses the adjusted price from the start of the new validity', () => {
    expect(resolveUnitPrice(adjustment, 'ITM-01', '2026-06-01')?.unitPrice).toBe('110');
  });

  it('respects an explicit end of validity', () => {
    const closed = [p({ validTo: '2026-03-31' })];
    expect(resolveUnitPrice(closed, 'ITM-01', '2026-04-10')).toBeNull();
  });

  it('breaks ties on the same start by the highest amendment number', () => {
    const tie = [p({ seqId: 5, unitPrice: '100', amendmentNumber: 2 }), p({ seqId: 4, unitPrice: '120', amendmentNumber: 1 })];
    expect(resolveUnitPrice(tie, 'ITM-01', '2026-02-01')?.unitPrice).toBe('100');
  });

  it('on a full tie uses the highest seqId', () => {
    const tie = [p({ seqId: 7, unitPrice: '130' }), p({ seqId: 9, unitPrice: '140' })];
    expect(resolveUnitPrice(tie, 'ITM-01', '2026-02-01')?.unitPrice).toBe('140');
  });

  it('unknown item returns null', () => {
    expect(resolveUnitPrice(adjustment, 'ITM-99', '2026-06-10')).toBeNull();
  });
});
