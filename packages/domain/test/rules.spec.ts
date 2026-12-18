import { CleaningRules } from '../src/rules/cleaning.rules';
import { DefaultCategoryRules } from '../src/rules/default.rules';
import { createDefaultRegistry } from '../src/rules/registry';
import { money } from '../src/money';

const f = (rules: { slaFactor(p: ReturnType<typeof money>): ReturnType<typeof money> }, pct: string) =>
  rules.slaFactor(money(pct)).toString();

describe('SLA rules per category', () => {
  const defaults = new DefaultCategoryRules();
  const cleaning = new CleaningRules();

  it.each([
    ['98', '1'],
    ['99.5', '1'],
    ['95', '0.97'],
    ['97.5', '0.995'],
    ['80', '0.9'],
  ])('default: SLA %s%% → factor %s', (pct, factor) => {
    expect(f(defaults, pct)).toBe(factor);
  });

  it.each([
    ['95', '1'],
    ['93', '0.96'],
    ['50', '0.8'],
  ])('LIMPEZA: SLA %s%% → factor %s', (pct, factor) => {
    expect(f(cleaning, pct)).toBe(factor);
  });

  it('unknown category uses the default rule', () => {
    expect(createDefaultRegistry().forCategory('XYZ')).toBeInstanceOf(DefaultCategoryRules);
  });

  it('LIMPEZA uses its specific rule', () => {
    expect(createDefaultRegistry().forCategory('LIMPEZA')).toBeInstanceOf(CleaningRules);
  });
});
