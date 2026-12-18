import Link from 'next/link';
import { Severity, StatusBadge } from '@/components/Badges';
import { apiServer } from '@/lib/api';
import { EXCEPTION_TYPE_LABEL, formatBRL, formatDate, REGION_LABEL } from '@/lib/format';
import type { ExceptionRow } from '@/lib/types';

const FILTERS = [
  { status: 'OPEN', label: 'Em aberto' },
  { status: 'CONFIRMED', label: 'Confirmadas' },
  { status: 'REJECTED', label: 'Rejeitadas' },
  { status: '', label: 'Todas' },
];

export default async function ExceptionsPage({ searchParams }: { searchParams: Promise<{ status?: string; type?: string }> }) {
  const sp = await searchParams;
  const status = sp.status ?? 'OPEN';
  const qs = new URLSearchParams();
  if (status) qs.set('status', status);
  if (sp.type) qs.set('type', sp.type);
  const rows = await apiServer<ExceptionRow[]>(`/exceptions?${qs}`);
  const total = rows.reduce((acc, r) => acc + Math.max(0, Number(r.impactAmount)), 0);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Exceções para análise</h1>
          <p className="mt-1 text-ink-soft">
            {rows.length === 0
              ? 'Nenhuma exceção neste filtro.'
              : `${rows.length} ${rows.length === 1 ? 'exceção' : 'exceções'}, somando ${formatBRL(total)} cobrados a maior.`}
          </p>
        </div>
        <nav aria-label="Filtrar por situação" className="flex rounded-md border border-line bg-surface p-0.5 text-sm">
          {FILTERS.map((f) => {
            const active = f.status === status;
            return (
              <Link
                key={f.label}
                href={f.status ? `/exceptions?status=${f.status}` : '/exceptions?status='}
                aria-current={active ? 'page' : undefined}
                className={`rounded px-3 py-1.5 ${active ? 'bg-ink text-white' : 'text-ink-soft hover:text-ink'}`}
              >
                {f.label}
              </Link>
            );
          })}
        </nav>
      </div>

      {sp.type && (
        <p className="mb-4 text-sm">
          Mostrando apenas: <strong>{EXCEPTION_TYPE_LABEL[sp.type] ?? sp.type}</strong>.{' '}
          <Link className="underline underline-offset-4" href={`/exceptions?status=${status}`}>
            Ver todos os tipos
          </Link>
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full text-left">
          <thead className="border-b border-line text-sm text-ink-soft">
            <tr>
              <th className="px-4 py-3 font-medium">Contrato</th>
              <th className="px-4 py-3 font-medium">O que foi encontrado</th>
              <th className="px-4 py-3 font-medium">Referência</th>
              <th className="px-4 py-3 font-medium">Data do serviço</th>
              <th className="px-4 py-3 text-right font-medium">Impacto</th>
              <th className="px-4 py-3 font-medium">Gravidade</th>
              <th className="px-4 py-3 font-medium">Situação</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const href = `/contracts/${r.contract.contractCode}?exception=${r.id}${r.servicePeriod ? `&servicePeriod=${r.servicePeriod}` : ''}`;
              return (
                <tr key={r.id} className="border-b border-line last:border-0 hover:bg-paper/60" data-testid="exception-row">
                  <td className="px-4 py-3">
                    <Link href={href} className="font-medium underline-offset-4 hover:underline">
                      {r.contract.contractCode}
                    </Link>
                    <div className="text-xs text-muted">{REGION_LABEL[r.contract.region] ?? r.contract.region}</div>
                  </td>
                  <td className="px-4 py-3">
                    <Link href={href} className="hover:underline underline-offset-4">
                      {EXCEPTION_TYPE_LABEL[r.type] ?? r.type}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-sm text-ink-soft">{r.bulletinId ?? r.miroDocNumber ?? 'Contrato inteiro'}</td>
                  <td className="num px-4 py-3 text-sm">{formatDate(r.servicePeriod)}</td>
                  <td className={`num px-4 py-3 text-right ${Number(r.impactAmount) < 0 ? 'text-ok' : ''}`}>{formatBRL(r.impactAmount)}</td>
                  <td className="px-4 py-3">
                    <Severity value={r.severity} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-muted">
        Impacto negativo significa valor cobrado a menos do que o contrato permite.
      </p>
    </div>
  );
}
