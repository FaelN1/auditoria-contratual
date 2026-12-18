import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { canonical } from '../common/canonical';
import { PrismaService } from '../prisma/prisma.service';
import { StreamUsage } from './ai-provider';
import { estimateCostUsd } from './cost';

export type GenerationType = 'DRAFT' | 'QUESTION';

export const contextHash = (ctx: unknown, promptVersion: string) =>
  createHash('sha256').update(`${promptVersion}:${canonical(ctx)}`).digest('hex');

@Injectable()
export class GenerationsService {
  constructor(private readonly prisma: PrismaService) {}

  async cachedDraft(exceptionId: string, hash: string): Promise<string | null> {
    const g = await this.prisma.aiGeneration.findFirst({
      where: { type: 'DRAFT', reference: exceptionId, contextHash: hash, text: { not: null } },
      orderBy: { createdAt: 'desc' },
    });
    return g?.text ?? null;
  }

  async record(g: {
    type: GenerationType;
    reference: string;
    contractId: string;
    contextHash: string;
    promptVersion: string;
    provider: string;
    usage: StreamUsage | null;
    text: string | null;
    userEmail: string;
  }): Promise<void> {
    const usage = g.usage ?? { inputTokens: 0, outputTokens: 0, model: 'unknown' };
    await this.prisma.aiGeneration.create({
      data: {
        type: g.type,
        reference: g.reference,
        contractId: g.contractId,
        contextHash: g.contextHash,
        promptVersion: g.promptVersion,
        provider: g.provider,
        model: usage.model,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        estimatedCostUsd: estimateCostUsd(usage.model, usage.inputTokens, usage.outputTokens),
        text: g.text,
        userEmail: g.userEmail,
      },
    });
  }
}
