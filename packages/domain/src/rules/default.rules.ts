import { Decimal, money } from '../money';
import type { AuditCheck } from '../audit/types';
import { CategoryRules } from './category-rules';

export abstract class SlaDeflatorRules implements CategoryRules {
  abstract readonly category: string;
  readonly extraChecks: AuditCheck[] = [];

  constructor(
    readonly slaTarget: Decimal,
    private readonly pctPerPoint: Decimal,
    private readonly capPct: Decimal,
  ) {}

  slaFactor(slaPct: Decimal): Decimal {
    if (slaPct.gte(this.slaTarget)) return money(1);
    const discount = Decimal.min(this.slaTarget.minus(slaPct).times(this.pctPerPoint), this.capPct).div(100);
    return money(1).minus(discount);
  }
}

export class DefaultCategoryRules extends SlaDeflatorRules {
  readonly category: string = '*';
  constructor() {
    super(money(98), money(1), money(10));
  }
}
