import { INestApplication } from '@nestjs/common';
import { AiProvider, RAW_AI_PROVIDER } from '../src/ai/ai-provider';
import { PrismaService } from '../src/prisma/prisma.service';
import { bootstrapData, createApp, login, USERS } from './helpers';

type Evt = { type: string; text?: string; citations?: { type: string; id: string }[]; message?: string; at: number };

async function readSse(url: string, init: RequestInit): Promise<{ status: number; events: Evt[] }> {
  const t0 = Date.now();
  const res = await fetch(url, init);
  if (!res.ok || !res.body) return { status: res.status, events: [] };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const events: Evt[] = [];
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const frame = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const data = frame.split('\n').find((l) => l.startsWith('data: '));
      if (data) events.push({ ...JSON.parse(data.slice(6)), at: Date.now() - t0 });
    }
  }
  return { status: res.status, events };
}

describe('streaming (SSE)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let base: string;
  const tokens: Record<string, string> = {};
  const auth = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    await bootstrapData(app);
    for (const [k, email] of Object.entries(USERS)) tokens[k] = await login(app, email);
    await app.listen(0);
    base = (await app.getUrl()).replace('[::1]', 'localhost');
  });
  afterAll(async () => {
    await app.close();
  });

  it('the draft arrives in chunks and ends with done', async () => {
    const e = await prisma.auditException.findFirstOrThrow({ where: { contract: { contractCode: 'CT-001' }, type: 'SLA_DEFLATOR_NOT_APPLIED' } });
    const { status, events } = await readSse(`${base}/exceptions/${e.id}/draft`, { headers: auth('ana') });
    expect(status).toBe(200);
    const chunks = events.filter((x) => x.type === 'chunk');
    expect(chunks.length).toBeGreaterThan(3);
    expect(events[events.length - 1].type).toBe('done');
    expect(chunks[0].at).toBeLessThan(events[events.length - 1].at);
    const text = chunks.map((c) => c.text).join('');
    expect(text).toContain('CT-001');
    expect(text).toContain('R$');
    expect(events[events.length - 1]).toEqual(expect.objectContaining({ generatedBy: 'mock', cached: false }));
  });

  it('draft of an exception from another region → 404', async () => {
    const e = await prisma.auditException.findFirstOrThrow({ where: { contract: { contractCode: 'CT-004' } } });
    const { status } = await readSse(`${base}/exceptions/${e.id}/draft`, { headers: auth('ana') });
    expect(status).toBe(404);
  });

  it('a question about a contract from another region → 404', async () => {
    const { status } = await readSse(`${base}/contracts/CT-003/ask`, {
      method: 'POST',
      headers: { ...auth('ana'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Qual o saldo?' }),
    });
    expect(status).toBe(404);
  });

  it('empty question → 400', async () => {
    const { status } = await readSse(`${base}/contracts/CT-001/ask`, {
      method: 'POST',
      headers: { ...auth('ana'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: '' }),
    });
    expect(status).toBe(400);
  });

  it('Q&A answers with verified citations', async () => {
    const { status, events } = await readSse(`${base}/contracts/CT-001/ask`, {
      method: 'POST',
      headers: { ...auth('ana'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Quais exceções e qual a vigência do contrato?' }),
    });
    expect(status).toBe(200);
    const done = events.find((x) => x.type === 'done')!;
    expect(done.citations!.length).toBeGreaterThan(0);
    expect(done.citations!.every((c) => ['event', 'exception'].includes(c.type))).toBe(true);
    expect(done).toEqual(expect.objectContaining({ invalidCitations: 0 }));
  });

  describe('generation cost and cache', () => {
    const draft = async (id: string) => readSse(`${base}/exceptions/${id}/draft`, { headers: auth('ana') });
    const textOf = (events: Evt[]) => events.filter((x) => x.type === 'chunk').map((c) => c.text).join('');

    it('records tokens and estimated cost of each draft and question', async () => {
      const e = await prisma.auditException.findFirstOrThrow({ where: { contract: { contractCode: 'CT-001' }, type: 'PRICE_MISMATCH' } });
      await prisma.aiGeneration.deleteMany({});
      await draft(e.id);
      await readSse(`${base}/contracts/CT-001/ask`, {
        method: 'POST',
        headers: { ...auth('ana'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Qual o saldo?' }),
      });
      const generations = await prisma.aiGeneration.findMany({ orderBy: { createdAt: 'asc' } });
      expect(generations.map((g) => g.type)).toEqual(['DRAFT', 'QUESTION']);
      for (const g of generations) {
        expect(g.provider).toBe('mock');
        expect(g.inputTokens).toBeGreaterThan(0);
        expect(g.outputTokens).toBeGreaterThan(0);
        expect(g.userEmail).toBe(USERS.ana);
      }
      const summary = await fetch(`${base}/extractions/summary`, { headers: auth('manager') }).then((r) => r.json());
      expect(summary.generations).toEqual(expect.objectContaining({ total: 2 }));
    });

    it('a new visit to the same draft comes from the cache, without calling the AI again', async () => {
      const e = await prisma.auditException.findFirstOrThrow({ where: { contract: { contractCode: 'CT-001' }, type: 'PRICE_MISMATCH' } });
      const first = await draft(e.id);
      const second = await draft(e.id);
      expect(second.events[second.events.length - 1]).toEqual(expect.objectContaining({ type: 'done', cached: true }));
      expect(textOf(second.events)).toBe(textOf(first.events));
      expect(second.events[0].at).toBeLessThan(150);
      expect(await prisma.aiGeneration.count({ where: { type: 'DRAFT', reference: e.id } })).toBe(1);
    });

    it('the draft is generated again when the exception calculation changes', async () => {
      const e = await prisma.auditException.findFirstOrThrow({ where: { contract: { contractCode: 'CT-001' }, type: 'PRICE_MISMATCH' } });
      await prisma.auditException.update({ where: { id: e.id }, data: { impactAmount: '123.45' } });
      try {
        const r = await draft(e.id);
        expect(r.events[r.events.length - 1]).toEqual(expect.objectContaining({ type: 'done', cached: false }));
        expect(textOf(r.events)).toContain('123,45');
      } finally {
        await prisma.auditException.update({ where: { id: e.id }, data: { impactAmount: e.impactAmount } });
      }
    });
  });

  describe('client cancellation', () => {
    let recApp: INestApplication;
    let recUrl: string;
    const seen = { aborted: false };
    beforeAll(async () => {
      const slow: AiProvider = {
        name: 'slow',
        extractLegalEvents: () => Promise.reject(new Error('x')),
        streamNotificationDraft: async function* () {
          yield 'x';
        },
        streamAnswer: async function* (_ctx, signal) {
          for (let i = 0; i < 100; i++) {
            if (signal?.aborted) {
              seen.aborted = true;
              return;
            }
            yield `part ${i} `;
            await new Promise((r) => setTimeout(r, 50));
          }
        },
      };
      recApp = await createApp((b) => b.overrideProvider(RAW_AI_PROVIDER).useValue(slow));
      await recApp.listen(0);
      recUrl = (await recApp.getUrl()).replace('[::1]', 'localhost');
    });
    afterAll(async () => {
      await recApp.close();
    });

    it('POST /ask cancels the AI generation when the client disconnects', async () => {
      const ctrl = new AbortController();
      const res = await fetch(`${recUrl}/contracts/CT-001/ask`, {
        method: 'POST',
        headers: { ...auth('ana'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Qual o saldo?' }),
        signal: ctrl.signal,
      });
      const reader = res.body!.getReader();
      await reader.read();
      ctrl.abort();
      const end = Date.now() + 3000;
      while (!seen.aborted && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
      expect(seen.aborted).toBe(true);
    });
  });

  describe('with a failing AI provider', () => {
    let failingApp: INestApplication;
    let url: string;
    beforeAll(async () => {
      const failing: AiProvider = {
        name: 'failing',
        extractLegalEvents: () => Promise.reject(new Error('x')),
        // eslint-disable-next-line require-yield
        streamNotificationDraft: async function* () {
          throw new Error('provedor indisponível');
        },
        // eslint-disable-next-line require-yield
        streamAnswer: async function* () {
          throw new Error('provedor indisponível');
        },
      };
      failingApp = await createApp((b) => b.overrideProvider(RAW_AI_PROVIDER).useValue(failing));
      await failingApp.listen(0);
      url = (await failingApp.getUrl()).replace('[::1]', 'localhost');
    });
    afterAll(async () => {
      await failingApp.close();
    });

    it('an AI error becomes an error event in the stream, without bringing the request down', async () => {
      const e = await prisma.auditException.findFirstOrThrow({ where: { contract: { contractCode: 'CT-001' } } });
      await prisma.aiGeneration.deleteMany({ where: { reference: e.id } });
      const { status, events } = await readSse(`${url}/exceptions/${e.id}/draft`, { headers: auth('ana') });
      expect(status).toBe(200);
      expect(events).toEqual([expect.objectContaining({ type: 'error' })]);
    });
  });
});
