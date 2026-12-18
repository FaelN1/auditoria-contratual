import { Prisma } from '@prisma/client';

const PRICES: Record<string, { input: number; output: number }> = {
  'gemini-2.5-flash': { input: 0.3, output: 2.5 },
  'gemini-2.5-flash-lite': { input: 0.1, output: 0.4 },
  'gemini-2.5-pro': { input: 1.25, output: 10 },
};

export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): Prisma.Decimal {
  const p = PRICES[model];
  if (!p) return new Prisma.Decimal(0);
  return new Prisma.Decimal(inputTokens).times(p.input).plus(new Prisma.Decimal(outputTokens).times(p.output)).div(1_000_000);
}
