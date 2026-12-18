import { EXCEPTION_STATUS_LABEL, SEVERITY_LABEL } from '@/lib/format';

const STATUS_STYLE: Record<string, string> = {
  OPEN: 'bg-pencil-soft text-pencil',
  CONFIRMED: 'bg-ok-soft text-ok',
  REJECTED: 'bg-paper text-ink-soft',
  RESOLVED: 'bg-paper text-muted',
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status] ?? ''}`}>
      {EXCEPTION_STATUS_LABEL[status] ?? status}
    </span>
  );
}

const SEV_DOT: Record<string, string> = { HIGH: 'bg-pencil', MEDIUM: 'bg-wait', LOW: 'bg-line-strong' };

export function Severity({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span aria-hidden className={`h-2 w-2 rounded-full ${SEV_DOT[value]}`} />
      {SEVERITY_LABEL[value] ?? value}
    </span>
  );
}
