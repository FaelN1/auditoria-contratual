import { ContractEvent, GedDocument } from '@prisma/client';

export interface Clause {
  source: 'EVENT' | 'DOCUMENT';
  document: string;
  excerpt: string;
  eventId?: string;
}

const literal = (s: string) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

const KEYWORDS: Record<string, (item?: string) => RegExp[]> = {
  PRICE_MISMATCH: (item) => [...(item ? [literal(item)] : []), /PREÇO|LPU|REAJUSTE/i],
  SLA_DEFLATOR_NOT_APPLIED: () => [/SLA|NÍVEL DE SERVIÇO/i],
  DURING_SUSPENSION: () => [/suspens/i],
  AFTER_TERMINATION: () => [/corte|encerramento/i],
  OUT_OF_TERM: () => [/VIGÊNCIA|prorrogad/i],
  CEILING_EXCEEDED: () => [/valor global|verba/i],
};

function sentences(text: string): string[] {
  return text.split(/(?<=\.)\s+(?=CLÁUSULA|[A-ZÀ-Ú])/).map((s) => s.trim()).filter(Boolean);
}

export function findClauses(
  type: string,
  events: ContractEvent[],
  documents: GedDocument[],
  item?: string,
): Clause[] {
  const out: Clause[] = events
    .filter((e) => e.literalClause)
    .map((e) => ({ source: 'EVENT' as const, document: e.description ?? e.type, excerpt: e.literalClause!, eventId: e.id }));
  const patterns = KEYWORDS[type]?.(item) ?? [];
  if (!patterns.length) return out;
  for (const d of documents) {
    for (const s of sentences(d.content)) {
      if (patterns.some((p) => p.test(s)) && !out.some((c) => c.excerpt === s)) {
        out.push({ source: 'DOCUMENT', document: d.fileName, excerpt: s });
      }
    }
  }
  return out.slice(0, 4);
}
