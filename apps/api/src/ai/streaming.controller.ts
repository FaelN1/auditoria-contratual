import { Body, Controller, Get, Inject, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { AuthUser } from '../auth/auth-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { parseOr400 } from '../common/zod';
import { ContractsService } from '../contracts/contracts.service';
import { ExceptionsService } from '../exceptions/exceptions.service';
import { AI_PROVIDER, AiProvider, ASK_PROMPT_VERSION, AskContext, DRAFT_PROMPT_VERSION, DraftContext, StreamUsage } from './ai-provider';
import { contextHash, GenerationsService } from './generations.service';
import { pipeSse } from './stream.util';

const AskBody = z.object({ question: z.string().trim().min(3).max(1000) });
const CITATION = /\[(event|exception):([^\]\s]+)\]/g;

@Controller()
export class StreamingController {
  constructor(
    @Inject(AI_PROVIDER) private readonly ai: AiProvider,
    private readonly exceptions: ExceptionsService,
    private readonly contracts: ContractsService,
    private readonly generations: GenerationsService,
  ) {}

  @Get('exceptions/:id/draft')
  async draft(@CurrentUser() user: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const e = await this.exceptions.get(user, id);
    const ctx: DraftContext = {
      contractCode: e.contract.contractCode,
      category: e.contract.category,
      region: e.contract.region,
      type: e.type,
      impactAmount: e.impactAmount.toFixed(2),
      servicePeriod: e.servicePeriod,
      bulletinId: e.bulletinId,
      miroDocNumber: e.miroDocNumber,
      calcMemory: e.calcMemory as unknown as DraftContext['calcMemory'],
      clauses: e.clauses.map((c) => c.excerpt),
    };
    const hash = contextHash(ctx, DRAFT_PROMPT_VERSION);
    const cached = await this.generations.cachedDraft(e.id, hash);
    if (cached !== null) {
      await pipeSse(res, async function* () { yield cached; }, () => ({ generatedBy: this.ai.name, cached: true }));
      return;
    }
    let usage: StreamUsage | null = null;
    await pipeSse(
      res,
      (signal) => this.ai.streamNotificationDraft(ctx, signal, (u) => (usage = u)),
      async (full) => {
        await this.generations.record({
          type: 'DRAFT', reference: e.id, contractId: e.contract.id, contextHash: hash, promptVersion: DRAFT_PROMPT_VERSION,
          provider: this.ai.name, usage, text: full, userEmail: user.email,
        });
        return { generatedBy: this.ai.name, cached: false };
      },
    );
  }

  @Post('contracts/:id/ask')
  async ask(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown, @Res() res: Response) {
    const { question } = parseOr400(AskBody, body);
    const t = await this.contracts.timeline(user, id);
    const exceptions = await this.exceptions.list(user, { contract: t.contract.contractCode });
    const ctx: AskContext = {
      question,
      contractCode: t.contract.contractCode,
      category: t.contract.category,
      region: t.contract.region,
      servicePeriod: t.servicePeriod,
      state: { status: t.state.status, version: t.state.version, currentEndDate: t.state.currentEndDate, cutoffDate: t.state.cutoffDate },
      balance: { ceiling: t.balance.ceiling, consumed: t.balance.consumed, balance: t.balance.balance },
      events: t.events
        .filter((e) => e.status === 'APPROVED')
        .map((e) => ({ id: e.id, type: e.type, effectiveDate: e.effectiveDate, endDate: e.endDate, literalClause: e.literalClause })),
      exceptions: exceptions.map((e) => ({ key: e.key, type: e.type, impactAmount: e.impactAmount.toFixed(2), status: e.status })),
    };
    const valid = new Set([...ctx.events.map((e) => `event:${e.id}`), ...ctx.exceptions.map((e) => `exception:${e.key}`)]);

    let usage: StreamUsage | null = null;
    await pipeSse(
      res,
      (signal) => this.ai.streamAnswer(ctx, signal, (u) => (usage = u)),
      async (full) => {
        await this.generations.record({
          type: 'QUESTION', reference: t.contract.id, contractId: t.contract.id, contextHash: contextHash(ctx, ASK_PROMPT_VERSION),
          promptVersion: ASK_PROMPT_VERSION, provider: this.ai.name, usage, text: null, userEmail: user.email,
        });
        const all = [...full.matchAll(CITATION)].map((m) => ({ type: m[1], id: m[2] }));
        const citations = all.filter((c, i) => valid.has(`${c.type}:${c.id}`) && all.findIndex((x) => x.id === c.id) === i);
        return { citations, invalidCitations: all.filter((c) => !valid.has(`${c.type}:${c.id}`)).length };
      },
    );
  }
}
