import { CategoryRules } from './category-rules';
import { CleaningRules } from './cleaning.rules';
import { DefaultCategoryRules } from './default.rules';

export class RulesRegistry {
  private readonly rules = new Map<string, CategoryRules>();
  private readonly fallback: CategoryRules = new DefaultCategoryRules();

  register(r: CategoryRules): this {
    this.rules.set(r.category, r);
    return this;
  }

  forCategory(category: string): CategoryRules {
    return this.rules.get(category) ?? this.fallback;
  }
}

export function createDefaultRegistry(): RulesRegistry {
  return new RulesRegistry().register(new CleaningRules());
}
