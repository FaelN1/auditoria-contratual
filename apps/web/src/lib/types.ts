export type Role = 'AUDITOR' | 'MANAGER' | 'ADMIN';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  regions: string[];
}

export interface CalcStep {
  description: string;
  value: string;
  source?: string;
}

export type ExceptionStatus = 'OPEN' | 'CONFIRMED' | 'REJECTED' | 'RESOLVED';

export interface ExceptionRow {
  id: string;
  key: string;
  type: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  status: ExceptionStatus;
  servicePeriod: string | null;
  bulletinId: string | null;
  miroDocNumber: string | null;
  impactAmount: string;
  contractVersion: number | null;
  version: number;
  decision: { decision: string; reason: string | null; comment: string | null } | null;
  decidedBy: string | null;
  decidedAt: string | null;
  contract: { id: string; contractCode: string; region: string; category: string };
}

export interface ExceptionDetail extends ExceptionRow {
  calcMemory: CalcStep[];
  clauses: { source: 'EVENT' | 'DOCUMENT'; document: string; excerpt: string; eventId?: string }[];
}

export interface TimelineEvent {
  id: string;
  type: string;
  effectiveDate: string;
  endDate: string | null;
  amount: string | null;
  description: string | null;
  source: 'SAP' | 'AI';
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUPERSEDED';
  literalClause: string | null;
  document: { fileName: string; documentType: string } | null;
}

export interface Timeline {
  contract: {
    id: string;
    contractCode: string;
    category: string;
    region: string;
    startDate: string;
    originalEndDate: string;
    initialCeiling: string;
  };
  servicePeriod: string;
  events: TimelineEvent[];
  versions: { version: number; since: string; eventId: string | null; description: string }[];
  state: {
    servicePeriod: string;
    status: 'NOT_STARTED' | 'ACTIVE' | 'SUSPENDED' | 'TERMINATED' | 'OUT_OF_TERM';
    currentEndDate: string;
    cutoffDate: string | null;
    activeSuspension: { id: string; effectiveDate: string; endDate: string | null } | null;
    ceiling: string;
    version: number;
    appliedEvents: string[];
  };
  balance: { ceiling: string; invoiced: string; reversed: string; consumed: string; balance: string };
  openExceptions: number;
}

export interface Extraction {
  id: string;
  status: string;
  provider: string;
  model: string;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: string;
  error: string | null;
  createdAt: string;
  reviewedBy: string | null;
  reviewComment: string | null;
  document: {
    attachmentId: string;
    fileName: string;
    documentType: string;
    content: string;
    contract: { contractCode: string; region: string };
  };
  events: TimelineEvent[];
}

export interface ExtractionSummary {
  extractions: number;
  tokens: number;
  estimatedCostUsd: string;
  generations: { total: number; tokens: number; estimatedCostUsd: string };
}
