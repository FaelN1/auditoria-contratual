import { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import request from 'supertest';
import { AiProvider, RAW_AI_PROVIDER } from '../src/ai/ai-provider';
import { DLQ_QUEUE, ExtractionService } from '../src/ai/extraction/extraction.service';
import { AuditService } from '../src/audit/audit.service';
import { sha256 } from '../src/ingestion/ingestion.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { bearer, bootstrapData, createApp, login, USERS, waitFor } from './helpers';

const nothingProcessing = (prisma: PrismaService) => async () =>
  (await prisma.aiExtraction.count({ where: { status: 'PROCESSING' } })) === 0;

describe('AI extraction pipeline', () => {
  describe('normal flow (mock provider)', () => {
    let app: INestApplication;
    let prisma: PrismaService;
    let svc: ExtractionService;
    const tokens: Record<string, string> = {};

    beforeAll(async () => {
      app = await createApp();
      prisma = app.get(PrismaService);
      svc = app.get(ExtractionService);
      await bootstrapData(app);
      for (const [k, email] of Object.entries(USERS)) tokens[k] = await login(app, email);
    });

    afterAll(async () => {
      await prisma.contractEvent.deleteMany({ where: { source: 'AI' } });
      await prisma.aiExtraction.deleteMany({});
      await app.get(AuditService).runAll();
      await app.close();
    });

    const openTypes = async (code: string) =>
      (await prisma.auditException.findMany({ where: { contract: { contractCode: code }, status: 'OPEN' } })).map((e) => e.type);

    it('processes only new or changed documents (incremental by hash)', async () => {
      expect(await svc.enqueueChanged()).toBe(9);
      await waitFor(nothingProcessing(prisma));
      expect(await svc.enqueueChanged()).toBe(0);

      const changed = 'CONTRATO Nº CT-004 (revisado). Valor global de R$ 10.000,00.';
      await prisma.gedDocument.update({ where: { attachmentId: '6' }, data: { content: changed, sha256: sha256(changed) } });
      expect(await svc.enqueueChanged()).toBe(1);
      await waitFor(nothingProcessing(prisma));
    });

    it('records tokens, estimated cost and prompt version per extraction', async () => {
      const ext = await prisma.aiExtraction.findMany();
      expect(ext.length).toBeGreaterThan(0);
      for (const e of ext) {
        expect(e.provider).toBe('mock');
        expect(e.promptVersion).toBe('extraction-v2');
        expect(e.inputTokens).toBeGreaterThan(0);
      }
    });

    it('the same event in two documents (term + legal notes) is not duplicated', async () => {
      const n = await prisma.contractEvent.count({ where: { type: 'SUSPENSION', contract: { contractCode: 'CT-002' } } });
      expect(n).toBe(1);
    });

    it('lists extractions with document and contract, filtered by status', async () => {
      const res = await request(app.getHttpServer()).get('/extractions?status=PENDING_REVIEW').set(bearer(tokens.manager)).expect(200);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body.every((x: { status: string }) => x.status === 'PENDING_REVIEW')).toBe(true);
      expect(res.body[0].document).toEqual(
        expect.objectContaining({ attachmentId: expect.any(String), fileName: expect.any(String), contract: expect.objectContaining({ contractCode: expect.any(String) }) }),
      );
    });

    it('an extracted event stays pending and only affects the audit after manager approval', async () => {
      const ext = await prisma.aiExtraction.findFirstOrThrow({
        where: { events: { some: { type: 'SUSPENSION' } } },
        include: { events: true },
      });
      expect(ext.status).toBe('PENDING_REVIEW');
      expect(ext.events[0]).toEqual(expect.objectContaining({ status: 'PENDING', source: 'AI', effectiveDate: '2026-03-01' }));
      expect(ext.events[0].literalClause).toMatch(/suspenso de 01\/03\/2026 a 31\/03\/2026/);
      expect(await openTypes('CT-002')).not.toContain('DURING_SUSPENSION');

      const url = `/extractions/${ext.id}/decision`;
      await request(app.getHttpServer()).post(url).set(bearer(tokens.ana)).send({ decision: 'APPROVE' }).expect(403);
      await request(app.getHttpServer()).post(url).set(bearer(tokens.bruno)).send({ decision: 'APPROVE' }).expect(404);
      const list = await request(app.getHttpServer()).get('/extractions').set(bearer(tokens.bruno)).expect(200);
      expect(list.body.map((x: { id: string }) => x.id)).not.toContain(ext.id);

      await request(app.getHttpServer()).post(url).set(bearer(tokens.manager)).send({ decision: 'APPROVE' }).expect(201);
      expect(await openTypes('CT-002')).toContain('DURING_SUSPENSION');
      await request(app.getHttpServer()).post(url).set(bearer(tokens.manager)).send({ decision: 'APPROVE' }).expect(409);
      const log = await prisma.auditLog.findFirstOrThrow({ where: { entityId: ext.id } });
      expect(log.action).toBe('EXTRACTION_APPROVE');
    });

    it('rejecting the extraction discards the events without affecting the audit', async () => {
      const ext = await prisma.aiExtraction.findFirstOrThrow({
        where: { events: { some: { type: 'TERMINATION' } } },
        include: { events: true },
      });
      await request(app.getHttpServer())
        .post(`/extractions/${ext.id}/decision`)
        .set(bearer(tokens.manager))
        .send({ decision: 'REJECT', comment: 'Termo ainda não assinado' })
        .expect(201);
      const events = await prisma.contractEvent.findMany({ where: { extractionId: ext.id } });
      expect(events.every((e) => e.status === 'REJECTED')).toBe(true);
      expect(await openTypes('CT-003')).not.toContain('AFTER_TERMINATION');
    });
  });

  describe('persistent provider failure', () => {
    let app: INestApplication;
    let prisma: PrismaService;
    const failing: AiProvider = {
      name: 'failing',
      extractLegalEvents: () => Promise.reject(new Error('provedor indisponível')),
      streamNotificationDraft: () => {
        throw new Error('indisponível');
      },
      streamAnswer: () => {
        throw new Error('indisponível');
      },
    };

    beforeAll(async () => {
      app = await createApp((b) => b.overrideProvider(RAW_AI_PROVIDER).useValue(failing));
      prisma = app.get(PrismaService);
      const ct = await prisma.contract.findUniqueOrThrow({ where: { contractCode: 'CT-004' } });
      await prisma.gedDocument.create({
        data: { attachmentId: 'T-FAIL', contractId: ct.id, documentType: 'ADITIVO', fileName: 'falha.pdf', content: 'Texto para falhar.', sha256: sha256('Texto para falhar.') },
      });
    });

    afterAll(async () => {
      const doc = await prisma.gedDocument.findUniqueOrThrow({ where: { attachmentId: 'T-FAIL' } });
      await prisma.aiExtraction.deleteMany({ where: { documentId: doc.id } });
      await prisma.gedDocument.delete({ where: { id: doc.id } });
      await app.close();
    });

    it('exhausts the attempts, marks FAILED and sends the job to the DLQ', async () => {
      expect(await app.get(ExtractionService).enqueueChanged()).toBeGreaterThanOrEqual(1);
      await waitFor(async () => {
        const e = await prisma.aiExtraction.findFirst({ where: { document: { attachmentId: 'T-FAIL' } } });
        return e?.status === 'FAILED';
      });
      const e = await prisma.aiExtraction.findFirstOrThrow({ where: { document: { attachmentId: 'T-FAIL' } } });
      expect(e.attempts).toBe(3);
      expect(e.error).toMatch(/indisponível|Circuit breaker/);
      const dlq = app.get<Queue>(getQueueToken(DLQ_QUEUE));
      const jobs = await dlq.getJobs(['waiting', 'delayed', 'completed', 'failed']);
      expect(jobs.map((j) => j.data.extractionId)).toContain(e.id);
    });
  });
});
