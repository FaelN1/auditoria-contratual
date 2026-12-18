import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AiProvider, RAW_AI_PROVIDER } from '../src/ai/ai-provider';
import { ExtractionService } from '../src/ai/extraction/extraction.service';
import { MockAiProvider } from '../src/ai/mock.provider';
import { AuthUser } from '../src/auth/auth-user';
import { AuditService } from '../src/audit/audit.service';
import { ExceptionsService } from '../src/exceptions/exceptions.service';
import { BalanceService } from '../src/ingestion/balance.service';
import { IngestionService, sha256 } from '../src/ingestion/ingestion.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { bearer, bootstrapData, createApp, login, USERS, waitFor } from './helpers';

const HALLUCINATION_MARKER = 'DOCUMENTO-TESTE-GROUNDING';

function hallucinatingProvider(): AiProvider {
  const mock = new MockAiProvider({ latencyMs: 0, failRate: 0 });
  return {
    name: 'mock',
    async extractLegalEvents(doc) {
      if (!doc.text.includes(HALLUCINATION_MARKER)) return mock.extractLegalEvents(doc);
      return {
        raw: {
          events: [
            { type: 'TERMINATION', effectiveDate: '2026-07-01', endDate: null, amount: null, literalClause: 'Fica encerrado o contrato em 01/07/2026 por conveniência.', confidence: 0.9 },
            { type: 'SUSPENSION', effectiveDate: '2026-09-01', endDate: '2026-09-30', amount: null, literalClause: 'As partes poderão negociar a suspensão dos serviços.', confidence: 0.8 },
          ],
        },
        usage: { inputTokens: 100, outputTokens: 50 },
        model: 'mock-regex-v1',
      };
    },
    streamNotificationDraft: (ctx, signal) => mock.streamNotificationDraft(ctx, signal),
    streamAnswer: (ctx, signal) => mock.streamAnswer(ctx, signal),
  };
}

describe('robustness: AI governance, concurrency and reopening', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let svc: ExtractionService;
  let ct004: string;
  const tokens: Record<string, string> = {};
  const testDocs: string[] = [];

  const nothingProcessing = async () => (await prisma.aiExtraction.count({ where: { status: 'PROCESSING' } })) === 0;

  async function createDocument(attachmentId: string, content: string) {
    testDocs.push(attachmentId);
    return prisma.gedDocument.create({
      data: { attachmentId, contractId: ct004, documentType: 'ADITIVO', fileName: `${attachmentId}.pdf`, content, sha256: sha256(content) },
    });
  }

  async function pendingExtraction(attachmentId: string, start: string, end: string) {
    const doc = await createDocument(attachmentId, `TERMO DE SUSPENSÃO ${attachmentId}. Fica o contrato suspenso de ${start} a ${end} por obras no local.`);
    await svc.enqueueChanged();
    await waitFor(nothingProcessing);
    return prisma.aiExtraction.findFirstOrThrow({ where: { documentId: doc.id }, include: { events: true } });
  }

  beforeAll(async () => {
    app = await createApp((b) => b.overrideProvider(RAW_AI_PROVIDER).useValue(hallucinatingProvider()));
    prisma = app.get(PrismaService);
    svc = app.get(ExtractionService);
    await bootstrapData(app);
    ct004 = (await prisma.contract.findUniqueOrThrow({ where: { contractCode: 'CT-004' } })).id;
    for (const [k, email] of Object.entries(USERS)) tokens[k] = await login(app, email);
    await svc.enqueueChanged();
    await waitFor(nothingProcessing);
  });

  afterAll(async () => {
    const docs = await prisma.gedDocument.findMany({ where: { attachmentId: { in: testDocs } } });
    const ids = docs.map((d) => d.id);
    await prisma.contractEvent.deleteMany({ where: { OR: [{ source: 'AI' }, { documentId: { in: ids } }] } });
    await prisma.aiExtraction.deleteMany({});
    await prisma.gedDocument.deleteMany({ where: { id: { in: ids } } });
    await app.get(IngestionService).runAll();
    await app.get(AuditService).runAll();
    await app.close();
  });

  describe('end-to-end grounding', () => {
    it('an invented clause, or one without the event facts, is discarded and nothing reaches human review', async () => {
      const doc = await createDocument(
        'T-GROUNDING',
        `${HALLUCINATION_MARKER}. TERMO ADITIVO. As partes poderão negociar a suspensão dos serviços. Demais cláusulas permanecem.`,
      );
      await svc.enqueueChanged();
      await waitFor(nothingProcessing);

      const ext = await prisma.aiExtraction.findFirstOrThrow({ where: { documentId: doc.id } });
      expect(ext.status).toBe('DISCARDED_GROUNDING');
      const discarded = (ext.output as { discarded: { reason: string }[] }).discarded;
      expect(discarded.map((d) => d.reason)).toEqual([
        expect.stringMatching(/não encontrada literalmente/),
        expect.stringMatching(/data de efeito 2026-09-01 não consta/),
      ]);
      expect(await prisma.contractEvent.count({ where: { documentId: doc.id } })).toBe(0);

      const list = await request(app.getHttpServer()).get('/extractions?status=PENDING_REVIEW').set(bearer(tokens.manager)).expect(200);
      expect(list.body.map((x: { id: string }) => x.id)).not.toContain(ext.id);
    });
  });

  describe('extraction from an old version of the document', () => {
    it('re-ingestion with new content makes the pending extraction and its events stale', async () => {
      const ext = await pendingExtraction('T-STALE', '01/08/2026', '15/08/2026');
      expect(ext.status).toBe('PENDING_REVIEW');

      const changed = 'TERMO DE SUSPENSÃO T-STALE (retificado). Fica o contrato suspenso de 01/08/2026 a 10/08/2026 por obras no local.';
      await app.get(IngestionService).upsertDocument({ attachmentId: 'T-STALE', contractId: ct004, documentType: 'ADITIVO', fileName: 'T-STALE.pdf', content: changed });

      const after = await prisma.aiExtraction.findUniqueOrThrow({ where: { id: ext.id }, include: { events: true } });
      expect(after.status).toBe('STALE');
      expect(after.events.every((e) => e.status === 'SUPERSEDED')).toBe(true);
      await request(app.getHttpServer()).post(`/extractions/${ext.id}/decision`).set(bearer(tokens.manager)).send({ decision: 'APPROVE' }).expect(409);
    });

    it('approval is refused if the document changed after the extraction', async () => {
      const ext = await pendingExtraction('T-HASH', '01/10/2026', '05/10/2026');
      await prisma.gedDocument.update({ where: { id: ext.documentId }, data: { content: 'alterado', sha256: sha256('alterado') } });

      const res = await request(app.getHttpServer()).post(`/extractions/${ext.id}/decision`).set(bearer(tokens.manager)).send({ decision: 'APPROVE' }).expect(409);
      expect(res.body.message).toMatch(/documento mudou/i);
      const events = await prisma.contractEvent.findMany({ where: { extractionId: ext.id } });
      expect(events.every((e) => e.status === 'PENDING')).toBe(true);
    });
  });

  describe('atomic approval', () => {
    it('a failure recomputing the ceiling rolls back the whole approval', async () => {
      const ext = await pendingExtraction('T-ATOMIC', '01/11/2026', '05/11/2026');
      const spy = jest.spyOn(app.get(BalanceService), 'refreshCeiling').mockRejectedValueOnce(new Error('simulated balance failure'));
      await request(app.getHttpServer()).post(`/extractions/${ext.id}/decision`).set(bearer(tokens.manager)).send({ decision: 'APPROVE' }).expect(500);
      spy.mockRestore();

      const after = await prisma.aiExtraction.findUniqueOrThrow({ where: { id: ext.id }, include: { events: true } });
      expect(after.status).toBe('PENDING_REVIEW');
      expect(after.events.every((e) => e.status === 'PENDING')).toBe(true);
      await request(app.getHttpServer()).post(`/extractions/${ext.id}/decision`).set(bearer(tokens.manager)).send({ decision: 'APPROVE' }).expect(201);
    });
  });

  describe('concurrency', () => {
    it('simultaneous re-audits of the same contract raise no error and no duplicate exceptions', async () => {
      const audit = app.get(AuditService);
      await prisma.auditException.deleteMany({ where: { contractId: ct004 } });
      const results = await Promise.allSettled(Array.from({ length: 5 }, () => audit.runForContract(ct004)));
      expect(results.filter((r) => r.status === 'rejected')).toEqual([]);
      const created = results.reduce((a, r) => a + (r.status === 'fulfilled' ? r.value.created : 0), 0);
      const total = await prisma.auditException.count({ where: { contractId: ct004 } });
      expect(created).toBe(total);
      expect(total).toBeGreaterThan(0);
    });

    it('extractions enqueued in parallel do not fail and the document is enqueued only once', async () => {
      await createDocument('T-PARALLEL', 'TERMO T-PARALLEL. Fica o contrato suspenso de 01/12/2026 a 05/12/2026 por obras no local.');
      const results = await Promise.allSettled([svc.enqueueChanged(), svc.enqueueChanged(), svc.enqueueChanged()]);
      expect(results.filter((r) => r.status === 'rejected')).toEqual([]);
      expect(results.reduce((a, r) => a + (r.status === 'fulfilled' ? r.value : 0), 0)).toBe(1);
      await waitFor(nothingProcessing);
    });
  });

  describe('already decided exception', () => {
    const key = 'QUANTITY_EXCEEDED:BM-4002';
    afterAll(async () => {
      await prisma.measurement.update({ where: { bulletinId: 'BM-4002' }, data: { quantity: 130 } });
    });

    it('reopens when the impact changes, keeping the previous decision in the history', async () => {
      const audit = app.get(AuditService);
      await audit.runForContract(ct004);
      const e = await prisma.auditException.findUniqueOrThrow({ where: { contractId_key: { contractId: ct004, key } } });
      const manager: AuthUser = { id: 'test', name: 'Gestor', email: USERS.manager, role: 'MANAGER', regions: ['SUDESTE', 'SUL'] };
      await app.get(ExceptionsService).decide(manager, e.id, { decision: 'CONFIRM', expectedVersion: e.version });

      await audit.runForContract(ct004);
      expect((await prisma.auditException.findUniqueOrThrow({ where: { id: e.id } })).status).toBe('CONFIRMED');

      await prisma.measurement.update({ where: { bulletinId: 'BM-4002' }, data: { quantity: 135 } });
      const r = await audit.runForContract(ct004);
      expect(r.reopened).toBe(1);
      const after = await prisma.auditException.findUniqueOrThrow({ where: { id: e.id } });
      expect(after.status).toBe('OPEN');
      expect(after.decision).toBeNull();
      expect(after.decidedBy).toBeNull();
      expect(after.version).toBeGreaterThan(e.version + 1);
      expect(after.impactAmount.toFixed(2)).not.toBe(e.impactAmount.toFixed(2));

      const log = await prisma.auditLog.findFirstOrThrow({ where: { entityId: e.id, action: 'EXCEPTION_REOPENED' } });
      expect(log.payload).toEqual(
        expect.objectContaining({ previousStatus: 'CONFIRMED', previousAmount: e.impactAmount.toFixed(2), newAmount: after.impactAmount.toFixed(2) }),
      );
    });
  });

  describe('AI usage summary', () => {
    it("totals documents, tokens and cost on the server, respecting the user's region", async () => {
      const total = await request(app.getHttpServer()).get('/extractions/summary').set(bearer(tokens.manager)).expect(200);
      const south = await request(app.getHttpServer()).get('/extractions/summary').set(bearer(tokens.bruno)).expect(200);
      const n = await prisma.aiExtraction.count();
      expect(total.body.extractions).toBe(n);
      expect(total.body.tokens).toBeGreaterThan(0);
      expect(typeof total.body.estimatedCostUsd).toBe('string');
      expect(south.body.extractions).toBeGreaterThan(0);
      expect(south.body.extractions).toBeLessThan(n);
      expect(total.body.byStatus).toEqual(expect.objectContaining({ DISCARDED_GROUNDING: 1 }));
      expect(total.body.generations).toEqual(expect.objectContaining({ total: expect.any(Number), estimatedCostUsd: expect.any(String) }));
    });
  });
});
