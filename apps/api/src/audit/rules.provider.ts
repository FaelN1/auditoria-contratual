import { Provider } from '@nestjs/common';
import { createDefaultRegistry, RulesRegistry } from '@dt/domain';

export const RULES_REGISTRY = Symbol('RULES_REGISTRY');

export const rulesProvider: Provider<RulesRegistry> = {
  provide: RULES_REGISTRY,
  useFactory: () => createDefaultRegistry(),
};
