import { z } from 'zod';

export const REJECTION_REASONS = [
  'RULE_FALSE_POSITIVE',
  'WRONG_SOURCE_DATA',
  'CLAUSE_MISREAD',
  'ALREADY_HANDLED',
  'OTHER',
] as const;

export const DecisionBody = z
  .object({
    decision: z.enum(['CONFIRM', 'REJECT']),
    reason: z.enum(REJECTION_REASONS).optional(),
    comment: z.string().trim().max(2000).optional(),
    expectedVersion: z.number().int().nonnegative(),
  })
  .superRefine((b, ctx) => {
    if (b.decision === 'REJECT' && !b.reason) ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Motivo obrigatório ao rejeitar' });
    if (b.reason === 'OTHER' && (b.comment ?? '').length < 10)
      ctx.addIssue({ code: 'custom', path: ['comment'], message: 'Descreva o motivo (mín. 10 caracteres)' });
  });

export type DecisionBody = z.infer<typeof DecisionBody>;
