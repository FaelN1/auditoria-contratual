import { ContractBase, ContractEvent, resolveContractState } from '../src/contract-state';

const base: ContractBase = {
  contractCode: 'CT-T',
  category: 'MANUTENCAO',
  region: 'SUDESTE',
  startDate: '2026-01-01',
  originalEndDate: '2026-06-30',
  initialCeiling: '100000',
};

const extension: ContractEvent = { id: 'p1', type: 'EXTENSION', effectiveDate: '2026-06-15', endDate: '2026-12-31' };

describe('resolveContractState', () => {
  it('an extension without added funds extends the term and keeps the ceiling', () => {
    const s = resolveContractState(base, [extension], '2026-08-10');
    expect(s.status).toBe('ACTIVE');
    expect(s.currentEndDate).toBe('2026-12-31');
    expect(s.ceiling.eq(100000)).toBe(true);
  });

  it('without an extension, service after the original end is out of term', () => {
    expect(resolveContractState(base, [], '2026-07-01').status).toBe('OUT_OF_TERM');
  });

  it('the extension with the latest effectiveDate defines the end, regardless of order', () => {
    const p2: ContractEvent = { id: 'p2', type: 'EXTENSION', effectiveDate: '2026-11-01', endDate: '2027-03-31' };
    const s = resolveContractState(base, [p2, extension], '2027-02-01');
    expect(s.currentEndDate).toBe('2027-03-31');
    expect(s.status).toBe('ACTIVE');
  });

  it('extensions with the same effective date: the latest end date wins, regardless of id', () => {
    const a: ContractEvent = { id: 'zzz', type: 'EXTENSION', effectiveDate: '2026-06-30', endDate: '2026-12-31' };
    const b: ContractEvent = { id: 'aaa', type: 'EXTENSION', effectiveDate: '2026-06-30', endDate: '2027-03-31' };
    expect(resolveContractState(base, [a, b], '2027-02-10').currentEndDate).toBe('2027-03-31');
    expect(resolveContractState(base, [b, a], '2027-02-10').currentEndDate).toBe('2027-03-31');
  });

  it('suspension is inclusive at both ends', () => {
    const susp: ContractEvent = { id: 's1', type: 'SUSPENSION', effectiveDate: '2026-03-01', endDate: '2026-03-31' };
    expect(resolveContractState(base, [susp], '2026-03-31').status).toBe('SUSPENDED');
    expect(resolveContractState(base, [susp], '2026-03-31').activeSuspension?.id).toBe('s1');
    expect(resolveContractState(base, [susp], '2026-04-01').status).toBe('ACTIVE');
  });

  it('termination: cutoff day is still active, the next day is terminated', () => {
    const term: ContractEvent = { id: 'e1', type: 'TERMINATION', effectiveDate: '2026-05-31' };
    expect(resolveContractState(base, [term], '2026-05-31').status).toBe('ACTIVE');
    const s = resolveContractState(base, [term], '2026-06-01');
    expect(s.status).toBe('TERMINATED');
    expect(s.cutoffDate).toBe('2026-05-31');
  });

  it('adds value amendments to the ceiling', () => {
    const a1: ContractEvent = { id: 'a1', type: 'VALUE_AMENDMENT', effectiveDate: '2026-02-01', amount: '2000' };
    const a2: ContractEvent = { id: 'a2', type: 'VALUE_AMENDMENT', effectiveDate: '2026-03-01', amount: '500.50' };
    expect(resolveContractState(base, [a1, a2], '2026-01-15').ceiling.eq('102500.50')).toBe(true);
  });

  it('version counts the events effective up to the service period', () => {
    expect(resolveContractState(base, [extension], '2026-02-01').version).toBe(1);
    const s = resolveContractState(base, [extension], '2026-07-01');
    expect(s.version).toBe(2);
    expect(s.appliedEvents.map((e) => e.id)).toEqual(['p1']);
  });

  it('before the start date the contract has not started', () => {
    expect(resolveContractState(base, [], '2025-12-31').status).toBe('NOT_STARTED');
  });
});
