import { INestApplication } from '@nestjs/common';
import { IngestionService, SourceInvoiceRow } from '../src/ingestion/ingestion.service';
import { SourceRepository } from '../src/ingestion/source.repository';
import { PrismaService } from '../src/prisma/prisma.service';
import { createApp } from './helpers';

describe('ingestion', () => {
  let app: INestApplication;
  let ingestion: IngestionService;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createApp();
    ingestion = app.get(IngestionService);
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app.close();
  });

  const balance = async (code: string) => {
    const c = await prisma.contract.findUniqueOrThrow({ where: { contractCode: code }, include: { balance: true } });
    return c.balance!;
  };

  it('is idempotent: the second run creates nothing new', async () => {
    const first = await ingestion.runAll();
    const counts = async () => ({
      contracts: await prisma.contract.count(),
      movements: await prisma.financialMovement.count(),
      events: await prisma.contractEvent.count(),
      documents: await prisma.gedDocument.count(),
    });
    const before = await counts();
    const second = await ingestion.runAll();
    expect(await counts()).toEqual(before);
    expect(first.newMovements + first.ignoredMovements).toBe(14);
    expect(await prisma.financialMovement.count({ where: { contract: { region: { not: 'TEST' } } } })).toBe(14);
    expect(second.newMovements).toBe(0);
    expect(second.ignoredMovements).toBe(14);
  });

  it('source movement types become INVOICE / REVERSAL', async () => {
    const types = await prisma.financialMovement.groupBy({ by: ['type'], where: { contract: { region: { not: 'TEST' } } }, _count: true });
    expect(Object.fromEntries(types.map((t) => [t.type, t._count]))).toEqual({ INVOICE: 13, REVERSAL: 1 });
  });

  it('the balance accounts for amendments and signed reversals', async () => {
    const ct4 = await balance('CT-004');
    expect(ct4.ceiling.toString()).toBe('12000');
    expect(ct4.consumed.toString()).toBe('13000');
    expect((await balance('CT-002')).consumed.toString()).toBe('45000');
  });

  it('an extension from the master table becomes an approved event; the source computed balance is ignored', async () => {
    const ct1 = await prisma.contract.findUniqueOrThrow({ where: { contractCode: 'CT-001' }, include: { events: true } });
    expect(ct1.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'EXTENSION', endDate: '2026-12-31', source: 'SAP', status: 'APPROVED' }),
      ]),
    );
  });

  it('a row with an invalid date goes to the error report without bringing ingestion down', async () => {
    const report = await ingestion.runAll();
    expect(report.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ table: 'tb_contratos_mestre', key: 'CT-005' })]),
    );
    expect(await prisma.contract.findUnique({ where: { contractCode: 'CT-005' } })).toBeNull();
    expect(report.contracts).toBe(4);
  });

  it('GED documents and legal notes become hashed documents', async () => {
    const docs = await prisma.gedDocument.findMany();
    expect(docs.map((d) => d.attachmentId)).toEqual(expect.arrayContaining(['1', '4', 'NOTES:CT-002']));
    expect(docs.find((d) => d.attachmentId === 'NOTES:CT-002')?.documentType).toBe('LEGAL_NOTES');
    expect(docs.every((d) => /^[a-f0-9]{64}$/.test(d.sha256))).toBe(true);
  });

  describe('re-ingestion after the source overwrites master table columns', () => {
    const sourceRow = async (code: string) => {
      const [row] = await app.get(SourceRepository).contracts().then((rs) => rs.filter((r) => r.cd_contrato === code));
      return row;
    };
    const approved = (code: string, type: string) =>
      prisma.contractEvent.findMany({ where: { contract: { contractCode: code }, type, source: 'SAP', status: 'APPROVED' } });

    afterAll(async () => {
      await ingestion.runAll();
    });

    it('correcting an amendment replaces the previous amount instead of adding to it', async () => {
      const row = await sourceRow('CT-004');
      await ingestion.ingestContract({ ...row, vl_aditivo_1: '2500.00' });
      expect((await balance('CT-004')).ceiling.toString()).toBe('12500');
      expect(await approved('CT-004', 'VALUE_AMENDMENT')).toHaveLength(1);
      await ingestion.ingestContract(row);
      expect((await balance('CT-004')).ceiling.toString()).toBe('12000');
      expect(await approved('CT-004', 'VALUE_AMENDMENT')).toHaveLength(1);
    });

    it('a new extension replaces the previous one and keeps history as SUPERSEDED', async () => {
      const row = await sourceRow('CT-001');
      await ingestion.ingestContract({ ...row, dt_prorrogacao_fim: '31/03/2027' });
      const active = await approved('CT-001', 'EXTENSION');
      expect(active.map((e) => e.endDate)).toEqual(['2027-03-31']);
      const superseded = await prisma.contractEvent.findMany({ where: { contract: { contractCode: 'CT-001' }, type: 'EXTENSION', status: 'SUPERSEDED' } });
      expect(superseded.map((e) => e.endDate)).toEqual(['2026-12-31']);
      await ingestion.ingestContract(row);
      expect((await approved('CT-001', 'EXTENSION')).map((e) => e.endDate)).toEqual(['2026-12-31']);
    });
  });

  describe('concurrency', () => {
    let contractId: string;
    beforeAll(async () => {
      const c = await prisma.contract.create({
        data: {
          contractCode: 'CT-CONC',
          category: 'MANUTENCAO',
          region: 'TEST',
          startDate: '2026-01-01',
          originalEndDate: '2026-12-31',
          initialCeiling: 100000,
          balance: { create: { ceiling: 100000 } },
        },
      });
      contractId = c.id;
    });

    const row = (miro: string): SourceInvoiceRow => ({
      nr_doc_miro: miro,
      cd_contrato: 'CT-CONC',
      id_boletim_ref: null,
      tp_movimento: 'FATURA',
      dt_emissao_nf: '2026-07-01',
      qtd_faturada: '1',
      vl_unitario_cobrado: '10',
      vl_total_movimento: '10.00',
    });

    it('the same row received 20 times in parallel is applied only once', async () => {
      const results = await Promise.all(Array.from({ length: 20 }, () => ingestion.ingestMovement(row('MIRO-DUP'))));
      expect(results.filter((r) => r === 'NEW')).toHaveLength(1);
      expect(results.filter((r) => r === 'DUPLICATE')).toHaveLength(19);
      const b = await prisma.contractBalance.findUniqueOrThrow({ where: { contractId } });
      expect(b.consumed.toString()).toBe('10');
    });

    it('50 distinct movements in parallel do not lose balance updates', async () => {
      const before = await prisma.contractBalance.findUniqueOrThrow({ where: { contractId } });
      await Promise.all(Array.from({ length: 50 }, (_, i) => ingestion.ingestMovement(row(`MIRO-P-${i}`))));
      const after = await prisma.contractBalance.findUniqueOrThrow({ where: { contractId } });
      expect(after.consumed.minus(before.consumed).toString()).toBe('500');
      expect(after.version - before.version).toBe(50);
    });
  });
});
