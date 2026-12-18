import { CONTRACT_STATUS_LABEL, EVENT_TYPE_LABEL, formatBRL, formatDate } from '@/lib/format';
import type { Timeline as TimelineData } from '@/lib/types';

const day = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};
const maxIso = (...xs: (string | null | undefined)[]) => xs.filter(Boolean).sort().at(-1)!;
const minIso = (...xs: (string | null | undefined)[]) => xs.filter(Boolean).sort()[0]!;
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const EVENT_STATUS: Record<string, { label: string; cls: string }> = {
  APPROVED: { label: 'Aprovado', cls: 'text-ok' },
  PENDING: { label: 'Aguardando aprovação', cls: 'text-wait' },
  REJECTED: { label: 'Rejeitado', cls: 'text-muted line-through' },
  SUPERSEDED: { label: 'Substituído por valor mais recente da origem', cls: 'text-muted line-through' },
};

export function Timeline({ data, exceptionId }: { data: TimelineData; exceptionId?: string }) {
  const { contract, state, versions, events } = data;
  const approved = events.filter((e) => e.status === 'APPROVED');
  const pending = events.filter((e) => e.status === 'PENDING');
  const termEnd = state.cutoffDate ? minIso(state.cutoffDate, state.currentEndDate) : state.currentEndDate;

  const start = minIso(contract.startDate, state.servicePeriod);
  const end = maxIso(state.currentEndDate, contract.originalEndDate, state.servicePeriod, ...events.map((e) => e.endDate), ...events.map((e) => e.effectiveDate));
  const span = Math.max(1, day(end) - day(start));
  const pad = span * 0.03;
  const pos = (iso: string) => Math.min(100, Math.max(0, ((day(iso) - day(start) + pad) / (span + 2 * pad)) * 100));
  const width = (a: string, b: string) => Math.max(0.4, pos(b) - pos(a));

  const months: { iso: string; label: string }[] = [];
  const [y0, m0] = start.split('-').map(Number);
  for (let y = y0, m = m0; `${y}-${String(m).padStart(2, '0')}-01` <= end; m === 12 ? ((m = 1), (y += 1)) : (m += 1)) {
    const iso = `${y}-${String(m).padStart(2, '0')}-01`;
    if (iso >= start) months.push({ iso, label: m === 1 || months.length === 0 ? `${MONTHS[m - 1]} ${y}` : MONTHS[m - 1] });
  }

  const suspensions = approved.filter((e) => e.type === 'SUSPENSION');
  const statusCls =
    state.status === 'ACTIVE' ? 'text-ok' : state.status === 'SUSPENDED' || state.status === 'TERMINATED' || state.status === 'OUT_OF_TERM' ? 'text-pencil' : 'text-ink';
  const currentVersion = versions.find((v) => v.version === state.version);
  const versionLabel = (v: (typeof versions)[number]) => {
    const ev = events.find((e) => e.id === v.eventId);
    return ev ? `${EVENT_TYPE_LABEL[ev.type] ?? ev.type}${ev.endDate && ev.type === 'EXTENSION' ? ` até ${formatDate(ev.endDate)}` : ''}` : 'Contrato original';
  };

  return (
    <section aria-labelledby="timeline-title" className="rounded-lg border border-line bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-[70ch]">
          <h2 id="timeline-title" className="text-lg font-semibold">
            Linha do tempo do contrato
          </h2>
          <p className="mt-1 text-ink-soft" data-testid="service-period-state">
            Em <strong className="text-ink">{formatDate(state.servicePeriod)}</strong> o contrato estava{' '}
            <strong className={statusCls}>{CONTRACT_STATUS_LABEL[state.status].toLowerCase()}</strong>, na versão{' '}
            <strong className="text-stamp">v{state.version}</strong> ({currentVersion ? versionLabel(currentVersion).toLowerCase() : 'contrato original'}). Fim de vigência
            considerado: {formatDate(state.currentEndDate)}
            {state.cutoffDate ? `, com corte em ${formatDate(state.cutoffDate)}` : ''}.
          </p>
        </div>
        <form className="flex items-end gap-2 text-sm" method="get">
          {exceptionId && <input type="hidden" name="exception" value={exceptionId} />}
          <label>
            <span className="mb-1 block text-ink-soft">Ver o contrato na data</span>
            <input type="date" name="servicePeriod" defaultValue={state.servicePeriod} className="rounded-md border border-line-strong px-2 py-1.5" />
          </label>
          <button type="submit" className="rounded-md border border-line-strong px-3 py-1.5 hover:border-ink">
            Atualizar
          </button>
        </form>
      </div>

      <div className="relative pt-7 pb-8" role="img" aria-label={`Linha do tempo de ${formatDate(start)} a ${formatDate(end)}`}>
        <div className="relative mb-2 h-9">
          {versions.map((v, i) => {
            const until = versions[i + 1]?.since ?? termEnd;
            const active = v.version === state.version;
            return (
              <div
                key={v.version}
                title={`v${v.version}: ${versionLabel(v)} (desde ${formatDate(v.since)})`}
                className={`absolute top-0 flex h-9 items-center overflow-hidden border-l-2 px-2 text-sm whitespace-nowrap ${
                  active ? 'z-10 border-stamp bg-stamp text-white' : 'border-line-strong bg-stamp-soft text-ink-soft'
                }`}
                style={{ left: `${pos(v.since)}%`, width: `${width(v.since, until)}%` }}
              >
                <span className="font-semibold">v{v.version}</span>
                <span className="ml-1.5 truncate">{versionLabel(v)}</span>
              </div>
            );
          })}
        </div>

        <div className="relative h-4">
          <div className="absolute h-4 rounded-sm bg-ink-soft" style={{ left: `${pos(contract.startDate)}%`, width: `${width(contract.startDate, contract.originalEndDate)}%` }} title="Vigência original" />
          {state.currentEndDate > contract.originalEndDate && (
            <div className="hatch-stamp absolute h-4 rounded-sm border border-stamp" style={{ left: `${pos(contract.originalEndDate)}%`, width: `${width(contract.originalEndDate, state.currentEndDate)}%` }} title="Prorrogação" />
          )}
          {suspensions.map((s) => (
            <div key={s.id} className="hatch-pencil absolute -top-1 h-6 border border-pencil bg-surface" style={{ left: `${pos(s.effectiveDate)}%`, width: `${width(s.effectiveDate, s.endDate ?? s.effectiveDate)}%` }} title={`Suspensão de ${formatDate(s.effectiveDate)} a ${formatDate(s.endDate)}`} />
          ))}
          {state.cutoffDate && (
            <div className="absolute -top-1 h-6 bg-surface/80" style={{ left: `${pos(state.cutoffDate)}%`, width: `${width(state.cutoffDate, maxIso(state.currentEndDate, state.cutoffDate))}%` }} title={`Encerrado em ${formatDate(state.cutoffDate)}`}>
              <div className="h-full border-l-2 border-ink" />
            </div>
          )}
          {pending.map((p) => (
            <div key={p.id} className="absolute -top-1.5 h-7 rounded-sm border-2 border-dashed border-wait" style={{ left: `${pos(p.effectiveDate)}%`, width: `${width(p.effectiveDate, p.endDate && p.endDate > p.effectiveDate ? p.endDate : p.effectiveDate)}%`, minWidth: 10 }} title={`${EVENT_TYPE_LABEL[p.type]} aguardando aprovação`} />
          ))}
        </div>

        <div className="relative mt-3 h-4 text-xs text-muted">
          {months.map((m) => (
            <span key={m.iso} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${pos(m.iso)}%` }}>
              {m.label}
            </span>
          ))}
        </div>

        <div className="pointer-events-none absolute top-0 bottom-0 z-20" style={{ left: `${pos(state.servicePeriod)}%` }} data-testid="service-period-marker">
          <div className="absolute top-0 bottom-0 w-0.5 -translate-x-1/2 bg-pencil" />
          <span className="absolute -top-0.5 -translate-x-1/2 rounded-sm bg-pencil px-1.5 text-xs font-medium whitespace-nowrap text-white">
            {formatDate(state.servicePeriod)}
          </span>
        </div>
      </div>

      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-soft">
        <li className="flex items-center gap-1.5"><span className="inline-block h-3 w-5 bg-ink-soft" />Vigência original</li>
        <li className="flex items-center gap-1.5"><span className="hatch-stamp inline-block h-3 w-5 border border-stamp" />Prorrogação</li>
        <li className="flex items-center gap-1.5"><span className="hatch-pencil inline-block h-3 w-5 border border-pencil" />Suspensão</li>
        <li className="flex items-center gap-1.5"><span className="inline-block h-3 w-5 border-2 border-dashed border-wait" />Aguardando aprovação</li>
        <li className="flex items-center gap-1.5"><span className="inline-block h-3 w-0.5 bg-pencil" />Data do serviço auditado</li>
      </ul>

      {events.length > 0 && (
        <details className="mt-4 border-t border-line pt-3">
          <summary className="cursor-pointer text-sm font-medium">Eventos jurídicos registrados ({events.length})</summary>
          <table className="mt-2 w-full text-sm">
            <tbody>
              {events.map((e) => (
                <tr key={e.id} className="border-b border-line last:border-0 align-top">
                  <td className="num py-2 pr-4 whitespace-nowrap">{formatDate(e.effectiveDate)}</td>
                  <td className="py-2 pr-4">
                    {EVENT_TYPE_LABEL[e.type] ?? e.type}
                    {e.endDate ? ` até ${formatDate(e.endDate)}` : ''}
                    {e.amount ? `, ${formatBRL(e.amount)}` : ''}
                    <div className="text-xs text-muted">{e.source === 'SAP' ? 'Tabela mestre do SAP' : `Extraído por IA de ${e.document?.fileName ?? 'documento'}`}</div>
                  </td>
                  <td className={`py-2 text-right whitespace-nowrap ${EVENT_STATUS[e.status].cls}`}>{EVENT_STATUS[e.status].label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}
