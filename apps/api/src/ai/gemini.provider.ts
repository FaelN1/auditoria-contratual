import { GoogleGenAI, Type } from '@google/genai';
import { AiProvider, AskContext, DraftContext, EXTRACTED_EVENT_TYPES, ExtractionOutput, OnUsage } from './ai-provider';
import { ASK_SYSTEM, askUser, DRAFT_SYSTEM, draftUser, EXTRACTION_SYSTEM, extractionUser } from './prompts';

const EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    events: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING, enum: [...EXTRACTED_EVENT_TYPES] },
          effectiveDate: { type: Type.STRING },
          endDate: { type: Type.STRING, nullable: true },
          amount: { type: Type.STRING, nullable: true },
          literalClause: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
        },
        required: ['type', 'effectiveDate', 'endDate', 'amount', 'literalClause', 'confidence'],
      },
    },
  },
  required: ['events'],
};

export interface GeminiOptions {
  apiKey?: string;
  model: string;
  vertexProject?: string;
  vertexLocation?: string;
}

export class GeminiProvider implements AiProvider {
  readonly name = 'gemini';
  private readonly ai: GoogleGenAI;

  constructor(private readonly opts: GeminiOptions) {
    this.ai = opts.vertexProject
      ? new GoogleGenAI({ vertexai: true, project: opts.vertexProject, location: opts.vertexLocation })
      : new GoogleGenAI({ apiKey: opts.apiKey });
  }

  async extractLegalEvents(doc: { contractCode: string; text: string }): Promise<ExtractionOutput> {
    const res = await this.ai.models.generateContent({
      model: this.opts.model,
      contents: extractionUser(doc.contractCode, doc.text),
      config: {
        systemInstruction: EXTRACTION_SYSTEM,
        responseMimeType: 'application/json',
        responseSchema: EXTRACTION_SCHEMA,
        temperature: 0,
      },
    });
    return {
      raw: res.text ?? '',
      usage: {
        inputTokens: res.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: res.usageMetadata?.candidatesTokenCount ?? 0,
      },
      model: this.opts.model,
    };
  }

  private async *stream(system: string, user: string, signal?: AbortSignal, onUsage?: OnUsage): AsyncIterable<string> {
    const stream = await this.ai.models.generateContentStream({
      model: this.opts.model,
      contents: user,
      config: { systemInstruction: system, temperature: 0.2, abortSignal: signal },
    });
    let inputTokens = 0;
    let outputTokens = 0;
    for await (const chunk of stream) {
      if (chunk.usageMetadata) {
        inputTokens = chunk.usageMetadata.promptTokenCount ?? inputTokens;
        outputTokens = chunk.usageMetadata.candidatesTokenCount ?? outputTokens;
      }
      if (chunk.text) yield chunk.text;
    }
    onUsage?.({ inputTokens, outputTokens, model: this.opts.model });
  }

  streamNotificationDraft(ctx: DraftContext, signal?: AbortSignal, onUsage?: OnUsage): AsyncIterable<string> {
    return this.stream(DRAFT_SYSTEM, draftUser(ctx), signal, onUsage);
  }

  streamAnswer(ctx: AskContext, signal?: AbortSignal, onUsage?: OnUsage): AsyncIterable<string> {
    return this.stream(ASK_SYSTEM, askUser(ctx), signal, onUsage);
  }
}
