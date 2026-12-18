import { CalcStep, ContractEventType, IsoDate } from '@dt/domain';

export const PROMPT_VERSION = 'extraction-v2';
export const DRAFT_PROMPT_VERSION = 'draft-v2';
export const ASK_PROMPT_VERSION = 'question-v2';
export const RAW_AI_PROVIDER = Symbol('RAW_AI_PROVIDER');
export const AI_PROVIDER = Symbol('AI_PROVIDER');

export type ExtractedEventType = ContractEventType;

export const EXTRACTED_EVENT_TYPES = ['SUSPENSION', 'TERMINATION', 'EXTENSION', 'VALUE_AMENDMENT', 'PRICE_ADJUSTMENT'] as const satisfies readonly ExtractedEventType[];

export interface ExtractedEvent {
  type: ExtractedEventType;
  effectiveDate: IsoDate;
  endDate: IsoDate | null;
  amount: string | null;
  literalClause: string;
  confidence: number;
}

export interface ExtractionOutput {
  raw: unknown;
  usage: { inputTokens: number; outputTokens: number };
  model: string;
}

export interface StreamUsage {
  inputTokens: number;
  outputTokens: number;
  model: string;
}
export type OnUsage = (u: StreamUsage) => void;

export interface DraftContext {
  contractCode: string;
  category: string;
  region: string;
  type: string;
  impactAmount: string;
  servicePeriod: string | null;
  bulletinId: string | null;
  miroDocNumber: string | null;
  calcMemory: CalcStep[];
  clauses: string[];
}

export interface AskContext {
  question: string;
  contractCode: string;
  category: string;
  region: string;
  servicePeriod: string;
  state: { status: string; version: number; currentEndDate: string; cutoffDate: string | null };
  balance: { ceiling: string; consumed: string; balance: string };
  events: { id: string; type: string; effectiveDate: string; endDate: string | null; literalClause: string | null }[];
  exceptions: { key: string; type: string; impactAmount: string; status: string }[];
}

export interface AiProvider {
  readonly name: string;
  extractLegalEvents(doc: { contractCode: string; text: string }): Promise<ExtractionOutput>;
  streamNotificationDraft(ctx: DraftContext, signal?: AbortSignal, onUsage?: OnUsage): AsyncIterable<string>;
  streamAnswer(ctx: AskContext, signal?: AbortSignal, onUsage?: OnUsage): AsyncIterable<string>;
}
