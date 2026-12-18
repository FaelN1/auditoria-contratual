import { Decimal } from '../money';
import type { AuditCheck } from '../audit/types';

export interface CategoryRules {
  readonly category: string;
  readonly slaTarget: Decimal;
  slaFactor(slaPct: Decimal): Decimal;
  readonly extraChecks: AuditCheck[];
}
