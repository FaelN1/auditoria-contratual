import { Decimal, InvalidDateError, parseIsoDate } from '@dt/domain';
import { z } from 'zod';
import { EXTRACTED_EVENT_TYPES, ExtractedEvent } from './ai-provider';

const isoDate = z.string().refine((s) => {
  try {
    parseIsoDate(s);
    return true;
  } catch (e) {
    if (e instanceof InvalidDateError) return false;
    throw e;
  }
}, 'invalid date (YYYY-MM-DD)');

export const ExtractedEventSchema = z.object({
  type: z.enum(EXTRACTED_EVENT_TYPES),
  effectiveDate: isoDate,
  endDate: isoDate.nullable(),
  amount: z.string().regex(/^\d+(\.\d{1,4})?$/).nullable(),
  literalClause: z.string().min(20),
  confidence: z.number().min(0).max(1),
});

export const ExtractionSchema = z.object({ events: z.array(ExtractedEventSchema) });

export interface DiscardedEvent {
  event: ExtractedEvent;
  reason: string;
}

export type ParseResult =
  | { ok: true; events: ExtractedEvent[]; discarded: DiscardedEvent[] }
  | { ok: false; reason: 'SCHEMA' | 'GROUNDING'; details: unknown[] };

const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function datesIn(text: string): Set<string> {
  const out = new Set<string>();
  const pad = (n: string | number) => String(n).padStart(2, '0');
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) out.add(`${m[3]}-${pad(m[2])}-${pad(m[1])}`);
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) out.add(`${m[1]}-${m[2]}-${m[3]}`);
  for (const m of text.matchAll(/\b(\d{1,2})º? de ([a-zç]+) de (\d{4})\b/gi)) {
    const month = MONTHS.indexOf(m[2].toLowerCase());
    if (month >= 0) out.add(`${m[3]}-${pad(month + 1)}-${pad(m[1])}`);
  }
  return out;
}

export function amountsIn(text: string): Decimal[] {
  const out: Decimal[] = [];
  for (const [tok] of text.matchAll(/\d[\d.,]*\d|\d/g)) {
    let n: string;
    if (tok.includes(',')) n = tok.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(tok)) n = tok.replace(/\./g, '');
    else n = tok;
    if (/^\d+(\.\d+)?$/.test(n)) out.push(new Decimal(n));
  }
  return out;
}

type Fact = 'effectiveDate' | 'endDate' | 'amount';

const FACTS: Record<ExtractedEvent['type'], Fact[]> = {
  SUSPENSION: ['effectiveDate', 'endDate'],
  TERMINATION: ['effectiveDate'],
  EXTENSION: ['endDate'],
  VALUE_AMENDMENT: ['amount'],
  PRICE_ADJUSTMENT: ['effectiveDate', 'amount'],
};

const FACT_LABEL: Record<Fact, string> = { effectiveDate: 'data de efeito', endDate: 'data de fim', amount: 'valor' };

function missingFact(e: ExtractedEvent): string | null {
  const dates = datesIn(e.literalClause);
  for (const f of FACTS[e.type]) {
    if (f === 'amount') {
      if (e.amount === null) return 'evento sem valor';
      const v = new Decimal(e.amount);
      if (!amountsIn(e.literalClause).some((a) => a.equals(v))) return `valor ${e.amount} não consta da cláusula citada`;
    } else {
      const d = e[f];
      if (d === null) return `evento sem ${FACT_LABEL[f]}`;
      if (!dates.has(d)) return `${FACT_LABEL[f]} ${d} não consta da cláusula citada`;
    }
  }
  return null;
}

export function parseExtraction(raw: unknown, text: string): ParseResult {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return { ok: false, reason: 'SCHEMA', details: ['invalid JSON'] };
    }
  }
  const parsed = ExtractionSchema.safeParse(value);
  if (!parsed.success) return { ok: false, reason: 'SCHEMA', details: parsed.error.issues };

  const doc = normalize(text);
  const events: ExtractedEvent[] = [];
  const discarded: DiscardedEvent[] = [];
  for (const e of parsed.data.events) {
    if (!doc.includes(normalize(e.literalClause))) {
      discarded.push({ event: e, reason: 'cláusula não encontrada literalmente no documento' });
      continue;
    }
    const missing = missingFact(e);
    if (missing) discarded.push({ event: e, reason: missing });
    else events.push(e);
  }
  if (!events.length && discarded.length) return { ok: false, reason: 'GROUNDING', details: discarded };
  return { ok: true, events, discarded };
}
