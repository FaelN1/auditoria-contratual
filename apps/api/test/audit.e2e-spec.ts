import { INestApplication } from '@nestjs/common';
import { AuditService } from '../src/audit/audit.service';
import { IngestionService } from '../src/ingestion/ingestion.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createApp } from './helpers';

describe('persisted audit', () => {
  let app: INestApplication;
  let audit: AuditService;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createApp();
    audit = app.get(AuditService);
    prisma = app.get(PrismaService);
    await app.get(IngestionService).runAll();
    await audit.runAll();
  });
  afterAll(async () => {
    await app.close();
  });

  const typesOf = async (code: string) =>
    (await prisma.auditException.findMany({ where: { contract: { contractCode: code }, status: { not: 'RESOLVED' } } }))
      .map((e) => e.type)
      .sort();

  it('produces the expected exceptions from the source tables', async () => {
    expect(await typesOf('CT-001')).toEqual(['PRICE_MISMATCH', 'SLA_DEFLATOR_NOT_APPLIED']);
    expect(await typesOf('CT-002')).toEqual(['DUPLICATE_BILLING']);
    expect(await typesOf('CT-003')).toEqual(['INVOICE_WITHOUT_BULLETIN']);
    expect(await typesOf('CT-004')).toEqual(['CEILING_EXCEEDED', 'QUANTITY_EXCEEDED']);
  });

  it('does not use pending events: without an approved suspension there is no DURING_SUSPENSION', async () => {
    const pending = await prisma.contractEvent.create({
      data: {
        contract: { connect: { contractCode: 'CT-002' } },
        type: 'SUSPENSION',
        effectiveDate: '2026-03-01',
        endDate: '2026-03-31',
        source: 'AI',
        status: 'PENDING',
      },
    });
    const ct2 = await prisma.contract.findUniqueOrThrow({ where: { contractCode: 'CT-002' } });
    await audit.runForContract(ct2.id);
    expect(await typesOf('CT-002')).not.toContain('DURING_SUSPENSION');
    await prisma.contractEvent.delete({ where: { id: pending.id } });
  });

  it('re-auditing is idempotent and preserves human decisions', async () => {
    const target = await prisma.auditException.findFirstOrThrow({ where: { type: 'PRICE_MISMATCH' } });
    await prisma.auditException.update({
      where: { id: target.id },
      data: { status: 'CONFIRMED', decision: { decision: 'CONFIRM' }, decidedBy: 'test' },
    });
    const before = await prisma.auditException.count();
    const r = await audit.runAll();
    expect(r.created).toBe(0);
    expect(r.updated).toBe(0);
    expect(await prisma.auditException.count()).toBe(before);
    const after = await prisma.auditException.findUniqueOrThrow({ where: { id: target.id } });
    expect(after.status).toBe('CONFIRMED');
    expect(after.decision).toEqual({ decision: 'CONFIRM' });
  });

  it('an open exception that no longer exists becomes RESOLVED', async () => {
    const ct1 = await prisma.contract.findUniqueOrThrow({ where: { contractCode: 'CT-001' } });
    const ghost = await prisma.auditException.create({
      data: {
        contractId: ct1.id,
        key: 'QUANTITY_EXCEEDED:BM-GHOST',
        type: 'QUANTITY_EXCEEDED',
        severity: 'HIGH',
        impactAmount: 1,
        calcMemory: [],
      },
    });
    const r = await audit.runForContract(ct1.id);
    expect(r.resolved).toBe(1);
    expect((await prisma.auditException.findUniqueOrThrow({ where: { id: ghost.id } })).status).toBe('RESOLVED');
  });

  it('the calculation memory points to the source of the numbers', async () => {
    const e = await prisma.auditException.findFirstOrThrow({
      where: { contract: { contractCode: 'CT-001' }, type: 'PRICE_MISMATCH' },
    });
    expect(e.impactAmount.toString()).toBe('100');
    expect(e.servicePeriod).toBe('2026-05-20');
    expect(JSON.stringify(e.calcMemory)).toContain('tb_itens_lpu_origem#id_seq=1');
  });
});
