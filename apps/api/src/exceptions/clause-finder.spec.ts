import { GedDocument } from '@prisma/client';
import { findClauses } from './clause-finder';

const doc = (content: string) => ({ fileName: 'aditivo.pdf', content }) as GedDocument;

describe('findClauses', () => {
  it('an item code with regex special characters does not break the search and matches literally', () => {
    const docs = [doc('CLÁUSULA 1. O item SRV-01(A)+ passa a custar R$ 10,00. CLÁUSULA 2. Outra coisa qualquer.')];
    expect(() => findClauses('PRICE_MISMATCH', [], docs, 'SRV-01(A)+')).not.toThrow();
    const r = findClauses('PRICE_MISMATCH', [], docs, 'SRV-01(A)+');
    expect(r[0].excerpt).toContain('SRV-01(A)+');
  });

  it('an item with a dot does not match any character', () => {
    const docs = [doc('CLÁUSULA 1. Item SRVX01 sem relação. CLÁUSULA 2. Outra coisa qualquer.')];
    expect(findClauses('PRICE_MISMATCH', [], docs, 'SRV.01')).toEqual([]);
  });
});
