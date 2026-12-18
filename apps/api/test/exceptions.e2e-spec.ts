import { INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { bearer, bootstrapData, createApp, login, USERS } from './helpers';

describe('exceptions and human decision', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tokens: Record<string, string> = {};

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    await bootstrapData(app);
    for (const [k, email] of Object.entries(USERS)) tokens[k] = await login(app, email);
  });
  afterAll(async () => {
    await app.close();
  });

  const exception = (code: string, type: string) =>
    prisma.auditException.findFirstOrThrow({ where: { contract: { contractCode: code }, type } });
  const open = async (code: string, type: string) => {
    const e = await exception(code, type);
    return prisma.auditException.update({
      where: { id: e.id },
      data: { status: 'OPEN', decision: Prisma.DbNull, decidedBy: null, decidedAt: null },
    });
  };

  it("lists only exceptions of the user's region", async () => {
    const res = await request(app.getHttpServer()).get('/exceptions').set(bearer(tokens.ana)).expect(200);
    const codes = new Set(res.body.map((e: { contract: { contractCode: string } }) => e.contract.contractCode));
    expect([...codes].sort()).toEqual(['CT-001', 'CT-002']);
    expect(res.body[0].calcMemory).toBeUndefined();
  });

  it('filters by type', async () => {
    const res = await request(app.getHttpServer()).get('/exceptions?type=CEILING_EXCEEDED').set(bearer(tokens.manager)).expect(200);
    expect(res.body.map((e: { type: string }) => e.type)).toEqual(['CEILING_EXCEEDED']);
  });

  it('filters by contract code', async () => {
    const res = await request(app.getHttpServer()).get('/exceptions?contract=CT-004').set(bearer(tokens.manager)).expect(200);
    expect(new Set(res.body.map((e: { contract: { contractCode: string } }) => e.contract.contractCode))).toEqual(new Set(['CT-004']));
  });

  it('the detail carries the calculation memory and the contract clause', async () => {
    const e = await exception('CT-001', 'SLA_DEFLATOR_NOT_APPLIED');
    const res = await request(app.getHttpServer()).get(`/exceptions/${e.id}`).set(bearer(tokens.ana)).expect(200);
    expect(res.body.calcMemory.length).toBeGreaterThan(3);
    expect(res.body.clauses[0]).toEqual(expect.objectContaining({ source: 'DOCUMENT', excerpt: expect.stringMatching(/SLA/) }));
  });

  it('exception from another region: detail and decision answer 404', async () => {
    const e = await exception('CT-004', 'CEILING_EXCEEDED');
    await request(app.getHttpServer()).get(`/exceptions/${e.id}`).set(bearer(tokens.ana)).expect(404);
    await request(app.getHttpServer())
      .post(`/exceptions/${e.id}/decision`)
      .set(bearer(tokens.ana))
      .send({ decision: 'CONFIRM', expectedVersion: e.version })
      .expect(404);
  });

  it('rejecting requires a reason; reason OTHER requires a comment', async () => {
    const e = await open('CT-001', 'SLA_DEFLATOR_NOT_APPLIED');
    const url = `/exceptions/${e.id}/decision`;
    const res = await request(app.getHttpServer()).post(url).set(bearer(tokens.ana)).send({ decision: 'REJECT', expectedVersion: e.version }).expect(400);
    expect(res.body.errors).toEqual([expect.objectContaining({ field: 'reason' })]);
    await request(app.getHttpServer())
      .post(url)
      .set(bearer(tokens.ana))
      .send({ decision: 'REJECT', reason: 'OTHER', expectedVersion: e.version })
      .expect(400);
  });

  it('simultaneous decisions: one wins, the other gets 409', async () => {
    const e = await open('CT-002', 'DUPLICATE_BILLING');
    const send = (decision: string, extra: object = {}) =>
      request(app.getHttpServer())
        .post(`/exceptions/${e.id}/decision`)
        .set(bearer(tokens.ana))
        .send({ decision, expectedVersion: e.version, ...extra });
    const results = await Promise.all([
      send('CONFIRM'),
      send('REJECT', { reason: 'RULE_FALSE_POSITIVE', comment: 'Teste de concorrência' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const log = await prisma.auditLog.findMany({ where: { entityId: e.id } });
    expect(log).toHaveLength(1);
    expect(['EXCEPTION_CONFIRMED', 'EXCEPTION_REJECTED']).toContain(log[0].action);
  });

  it('structured feedback is recorded on rejection', async () => {
    const e = await open('CT-001', 'PRICE_MISMATCH');
    const res = await request(app.getHttpServer())
      .post(`/exceptions/${e.id}/decision`)
      .set(bearer(tokens.ana))
      .send({ decision: 'REJECT', reason: 'WRONG_SOURCE_DATA', comment: 'Preço corrigido no SAP', expectedVersion: e.version })
      .expect(201);
    expect(res.body.status).toBe('REJECTED');
    expect(res.body.decision).toEqual(expect.objectContaining({ decision: 'REJECT', reason: 'WRONG_SOURCE_DATA', comment: 'Preço corrigido no SAP' }));
  });

  it('an auditor cannot run ingestion', async () => {
    await request(app.getHttpServer()).post('/ingestion/run').set(bearer(tokens.ana)).expect(403);
  });
});
