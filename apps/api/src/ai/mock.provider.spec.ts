import { MockAiProvider } from './mock.provider';
import { parseExtraction } from './schemas';

describe('MockAiProvider (deterministic extraction)', () => {
  const ai = new MockAiProvider({ latencyMs: 0, failRate: 0 });

  it.each([
    ['fica o contrato suspenso de 01/03/2026 a 31/03/2026, período X.', { type: 'SUSPENSION', effectiveDate: '2026-03-01', endDate: '2026-03-31' }],
    ['CLÁUSULA 1ª - fica estabelecida a data de corte em 30/09/2026.', { type: 'TERMINATION', effectiveDate: '2026-09-30' }],
    ['CLÁUSULA 1ª - PRAZO: fica o contrato prorrogado até 31/12/2026, sem acréscimo.', { type: 'EXTENSION', endDate: '2026-12-31' }],
    ['o preço unitário do item ITM-MAN-01 passa a R$ 110,00 a partir de 01/06/2026.', { type: 'PRICE_ADJUSTMENT', effectiveDate: '2026-06-01', amount: '110.00' }],
  ])('extracts from %p', async (text, expected) => {
    const out = await ai.extractLegalEvents({ contractCode: 'CT-X', text });
    const r = parseExtraction(out.raw, text);
    expect(r.ok && r.events).toEqual([expect.objectContaining(expected)]);
    expect(out.usage.inputTokens).toBeGreaterThan(0);
  });

  it('text without legal events → empty list', async () => {
    const out = await ai.extractLegalEvents({ contractCode: 'CT-X', text: 'Contrato de limpeza. Meta de SLA de 95%.' });
    expect(parseExtraction(out.raw, 'x')).toEqual({ ok: true, events: [], discarded: [] });
  });
});
