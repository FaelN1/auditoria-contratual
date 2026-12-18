import { money } from '../money';
import { SlaDeflatorRules } from './default.rules';

export class CleaningRules extends SlaDeflatorRules {
  readonly category = 'LIMPEZA';
  constructor() {
    super(money(95), money(2), money(20));
  }
}
