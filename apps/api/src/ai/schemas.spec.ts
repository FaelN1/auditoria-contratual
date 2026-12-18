import { parseExtraction } from './schemas';

const text = 'TERMO DE SUSPENSÃO. CLÁUSULA ÚNICA: fica o contrato suspenso de 01/03/2026 a 31/03/2026, período sem serviços.';

const event = (over: object = {}) => ({
  type: 'SUSPENSION',
  effectiveDate: '2026-03-01',
  endDate: '2026-03-31',
  amount: null,
  literalClause: 'fica o contrato suspenso de 01/03/2026 a 31/03/2026',
  confidence: 0.95,
  ...over,
});

describe('parseExtraction', () => {
  it('accepts an event whose clause is present in the text (whitespace normalized)', () => {
    const r = parseExtraction({ events: [event({ literalClause: 'fica o  contrato\nsuspenso de 01/03/2026 a 31/03/2026' })] }, text);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.events).toHaveLength(1);
  });

  it('a clause that does not exist in the document is rejected by grounding', () => {
    const r = parseExtraction({ events: [event({ literalClause: 'o contrato fica suspenso por 90 dias' })] }, text);
    expect(r).toEqual({ ok: false, reason: 'GROUNDING', details: expect.any(Array) });
  });

  it('discards only the event without grounding and keeps the others', () => {
    const r = parseExtraction({ events: [event(), event({ type: 'TERMINATION', literalClause: 'encerramento inventado pelo modelo' })] }, text);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.events).toHaveLength(1);
      expect(r.discarded).toHaveLength(1);
    }
  });

  it('JSON outside the schema → SCHEMA', () => {
    expect(parseExtraction({ events: [event({ type: 'PENALTY' })] }, text)).toEqual(
      expect.objectContaining({ ok: false, reason: 'SCHEMA' }),
    );
    expect(parseExtraction('not json', text)).toEqual(expect.objectContaining({ ok: false, reason: 'SCHEMA' }));
  });

  it('impossible date → SCHEMA', () => {
    expect(parseExtraction({ events: [event({ effectiveDate: '2026-02-31' })] }, text)).toEqual(
      expect.objectContaining({ ok: false, reason: 'SCHEMA' }),
    );
  });

  it('an empty list is valid (document without events)', () => {
    expect(parseExtraction({ events: [] }, text)).toEqual({ ok: true, events: [], discarded: [] });
  });

  describe('fact grounding: the event dates and amounts must appear in the cited clause', () => {
    it('an effective date missing from the clause discards the event', () => {
      const r = parseExtraction({ events: [event({ effectiveDate: '2026-03-05' })] }, text);
      expect(r).toEqual(expect.objectContaining({ ok: false, reason: 'GROUNDING' }));
    });

    it('an end date missing from the clause discards the event', () => {
      const r = parseExtraction({ events: [event({ endDate: '2026-04-30' })] }, text);
      expect(r).toEqual(expect.objectContaining({ ok: false, reason: 'GROUNDING' }));
    });

    it('a generic excerpt without the event facts is discarded even though it exists in the document', () => {
      const r = parseExtraction({ events: [event({ literalClause: 'TERMO DE SUSPENSÃO. CLÁUSULA ÚNICA' })] }, text);
      expect(r).toEqual(expect.objectContaining({ ok: false, reason: 'GROUNDING' }));
    });

    const amendment = 'TERMO ADITIVO. O valor global do contrato fica acrescido de R$ 2.000,00 a partir de 01/06/2026.';
    const ev = (over: object) =>
      event({ type: 'VALUE_AMENDMENT', effectiveDate: '2026-06-01', endDate: null, literalClause: 'fica acrescido de R$ 2.000,00 a partir de 01/06/2026', ...over });

    it('an amount in Brazilian format in the clause matches the event amount', () => {
      const r = parseExtraction({ events: [ev({ amount: '2000.00' })] }, amendment);
      expect(r.ok).toBe(true);
    });

    it('an event amount different from the clause amount discards the event', () => {
      const r = parseExtraction({ events: [ev({ amount: '20000.00' })] }, amendment);
      expect(r).toEqual(expect.objectContaining({ ok: false, reason: 'GROUNDING' }));
    });

    it('a value amendment without an amount is discarded', () => {
      const r = parseExtraction({ events: [ev({ amount: null })] }, amendment);
      expect(r).toEqual(expect.objectContaining({ ok: false, reason: 'GROUNDING' }));
    });

    it('accepts a date written out in words in the clause', () => {
      const t = 'TERMO DE ENCERRAMENTO. Fica estabelecida a data de corte em 30 de setembro de 2026.';
      const r = parseExtraction(
        { events: [event({ type: 'TERMINATION', effectiveDate: '2026-09-30', endDate: null, literalClause: 'Fica estabelecida a data de corte em 30 de setembro de 2026.' })] },
        t,
      );
      expect(r.ok).toBe(true);
    });
  });
});
