import { parseBrDate } from '@dt/domain';
import { AiProvider, AskContext, DraftContext, ExtractedEvent, ExtractionOutput, OnUsage } from './ai-provider';
import { brDate, brl, CATEGORY_LABEL, EVENT_LABEL, humanize, REGION_LABEL, STATUS_LABEL, TYPE_DESCRIPTION } from './format';

const DATE = '(\\d{2}/\\d{2}/\\d{4})';
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('aborted'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new Error('aborted'));
    });
  });

function sentenceAround(text: string, index: number): string {
  const before = text.lastIndexOf('. ', index);
  const start = before === -1 ? 0 : before + 2;
  const dot = text.indexOf('.', index);
  const end = dot === -1 ? text.length : dot + 1;
  return text.slice(start, end).trim();
}

const estimateTokens = (s: string) => Math.ceil(s.length / 4);

export class MockAiProvider implements AiProvider {
  readonly name = 'mock';

  constructor(private readonly opts: { latencyMs: number; failRate: number }) {}

  private maybeFail(): void {
    if (this.opts.failRate > 0 && Math.random() < this.opts.failRate) throw new Error('Simulated AI provider failure');
  }

  async extractLegalEvents(doc: { contractCode: string; text: string }): Promise<ExtractionOutput> {
    this.maybeFail();
    const t = doc.text;
    const events: ExtractedEvent[] = [];
    const add = (m: RegExpExecArray | null, build: (m: RegExpExecArray) => Omit<ExtractedEvent, 'literalClause'>) => {
      if (m) events.push({ ...build(m), literalClause: sentenceAround(t, m.index) });
    };
    add(new RegExp(`suspens[oa] de ${DATE} a ${DATE}`, 'i').exec(t), (m) => ({
      type: 'SUSPENSION', effectiveDate: parseBrDate(m[1]), endDate: parseBrDate(m[2]), amount: null, confidence: 0.93,
    }));
    add(new RegExp(`data de corte em ${DATE}`, 'i').exec(t), (m) => ({
      type: 'TERMINATION', effectiveDate: parseBrDate(m[1]), endDate: null, amount: null, confidence: 0.95,
    }));
    add(new RegExp(`prorrogad[oa] até ${DATE}`, 'i').exec(t), (m) => ({
      type: 'EXTENSION', effectiveDate: parseBrDate(m[1]), endDate: parseBrDate(m[1]), amount: null, confidence: 0.7,
    }));
    add(new RegExp(`passa a R\\$ ?([\\d.]+,\\d{2}) a partir de ${DATE}`, 'i').exec(t), (m) => ({
      type: 'PRICE_ADJUSTMENT',
      effectiveDate: parseBrDate(m[2]),
      endDate: null,
      amount: m[1].replace(/\./g, '').replace(',', '.'),
      confidence: 0.9,
    }));
    return {
      raw: { events },
      usage: { inputTokens: estimateTokens(t) + 350, outputTokens: estimateTokens(JSON.stringify(events)) },
      model: 'mock-regex-v1',
    };
  }

  private async *stream(text: string, signal?: AbortSignal, usage?: { ctx: unknown; onUsage?: OnUsage }): AsyncIterable<string> {
    this.maybeFail();
    const total = this.opts.latencyMs;
    await sleep(Math.round(total * 0.6), signal);
    const parts = text.match(/\S+\s*/g) ?? [text];
    const chunkSize = Math.max(1, Math.ceil(parts.length / 25));
    const chunks: string[] = [];
    for (let i = 0; i < parts.length; i += chunkSize) chunks.push(parts.slice(i, i + chunkSize).join(''));
    for (const c of chunks) {
      await sleep(Math.round((total * 0.4) / chunks.length), signal);
      yield c;
    }
    usage?.onUsage?.({ inputTokens: estimateTokens(JSON.stringify(usage.ctx)) + 200, outputTokens: estimateTokens(text), model: 'mock-template-v1' });
  }

  streamNotificationDraft(ctx: DraftContext, signal?: AbortSignal, onUsage?: OnUsage): AsyncIterable<string> {
    const ref = ctx.bulletinId ? `ao boletim de medição ${ctx.bulletinId}` : ctx.miroDocNumber ? `ao documento ${ctx.miroDocNumber}` : 'ao contrato';
    const steps = ctx.calcMemory.slice(-4).map((s) => `- ${humanize(s.description)}: ${humanize(s.value)}`).join('\n');
    const basis = ctx.clauses[0] ? `"${ctx.clauses[0]}"` : 'as condições contratuais vigentes';
    const text = [
      `Assunto: Notificação de divergência — Contrato ${ctx.contractCode}`,
      '',
      'Prezados,',
      '',
      `No processo de auditoria do contrato ${ctx.contractCode} (${CATEGORY_LABEL[ctx.category] ?? ctx.category}, Regional ${REGION_LABEL[ctx.region] ?? ctx.region}), identificamos ${TYPE_DESCRIPTION[ctx.type] ?? ctx.type}, referente ${ref}` +
        (ctx.servicePeriod ? `, competência ${brDate(ctx.servicePeriod)}` : '') +
        `. O impacto apurado é de ${brl(ctx.impactAmount)}.`,
      '',
      `Fundamentação: ${basis}.`,
      '',
      'Memória de cálculo (resumo):',
      steps,
      '',
      'Solicitamos manifestação formal em até 5 (cinco) dias úteis, com a documentação que julgarem pertinente. Na ausência de manifestação, o valor será tratado conforme as cláusulas contratuais.',
      '',
      'Atenciosamente,',
      'Auditoria de Contratos',
    ].join('\n');
    return this.stream(text, signal, { ctx, onUsage });
  }

  streamAnswer(ctx: AskContext, signal?: AbortSignal, onUsage?: OnUsage): AsyncIterable<string> {
    const q = ctx.question.toLowerCase();
    const lines: string[] = [];
    if (/saldo|teto|valor|consum/.test(q)) {
      lines.push(`O teto do contrato ${ctx.contractCode} é ${brl(ctx.balance.ceiling)}, com ${brl(ctx.balance.consumed)} consumidos e saldo de ${brl(ctx.balance.balance)}.`);
    }
    if (/vig|prazo|prorrog|suspen|encerr|corte|vers/.test(q)) {
      lines.push(`Em ${brDate(ctx.servicePeriod)} o contrato está ${STATUS_LABEL[ctx.state.status] ?? ctx.state.status} (versão v${ctx.state.version}), com fim de vigência em ${brDate(ctx.state.currentEndDate)}` +
        (ctx.state.cutoffDate ? ` e data de corte em ${brDate(ctx.state.cutoffDate)}` : '') + '.');
      for (const e of ctx.events.filter((ev) => ev.literalClause).slice(0, 2)) lines.push(`Fundamento: "${e.literalClause}" [event:${e.id}]`);
      for (const e of ctx.events.filter((ev) => !ev.literalClause).slice(0, 2)) {
        lines.push(`${EVENT_LABEL[e.type] ?? e.type} com efeito em ${brDate(e.effectiveDate)} [event:${e.id}]`);
      }
    }
    if (/exce|diverg|problema|irregular|alerta/.test(q) || !lines.length) {
      const open = ctx.exceptions.filter((e) => e.status === 'OPEN');
      lines.push(open.length
        ? `Há ${open.length} exceção(ões) em aberto: ` + open.map((e) => `${e.type} de ${brl(e.impactAmount)} [exception:${e.key}]`).join('; ') + '.'
        : 'Não há exceções em aberto para este contrato.');
    }
    lines.push('', 'Resposta baseada exclusivamente nos dados consolidados do contrato; valores calculados pelo motor determinístico.');
    return this.stream(lines.join('\n'), signal, { ctx, onUsage });
  }
}
