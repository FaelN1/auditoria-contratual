import { humanize } from '@/lib/format';
import type { CalcStep } from '@/lib/types';

export function CalcMemory({ steps }: { steps: CalcStep[] }) {
  return (
    <ol className="space-y-2.5" data-testid="calc-memory">
      {steps.map((s, i) => (
        <li key={i} className="grid grid-cols-[1.5rem_1fr_auto] gap-x-2 text-sm">
          <span className="num text-muted">{i + 1}.</span>
          <span>
            {humanize(s.description)}
            {s.source && <span className="block text-xs text-muted">{s.source}</span>}
          </span>
          <span className="num text-right font-medium">{humanize(s.value)}</span>
        </li>
      ))}
    </ol>
  );
}
