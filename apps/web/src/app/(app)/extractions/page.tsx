import Link from 'next/link';
import { ExtractionReview } from '@/components/ExtractionReview';
import { apiServer, currentUser } from '@/lib/api';
import type { Extraction, ExtractionSummary } from '@/lib/types';

const FILTERS = [
  { status: 'PENDING_REVIEW', label: 'Aguardando revisão' },
  { status: 'APPROVED', label: 'Aprovadas' },
  { status: 'REJECTED', label: 'Rejeitadas' },
  { status: 'NO_NEW_EVENTS', label: 'Sem eventos novos' },
  { status: 'DISCARDED_GROUNDING', label: 'Descartadas pela checagem' },
  { status: 'STALE', label: 'Documento alterado' },
  { status: 'FAILED', label: 'Com falha' },
];

export default async function ExtractionsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = 'PENDING_REVIEW' } = await searchParams;
  const [user, list, summary] = await Promise.all([
    currentUser(),
    apiServer<Extraction[]>(`/extractions?status=${encodeURIComponent(status)}`),
    apiServer<ExtractionSummary>('/extractions/summary'),
  ]);
  const canApprove = user.role === 'MANAGER' || user.role === 'ADMIN';

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-[70ch]">
          <h1 className="text-2xl font-semibold tracking-tight">Eventos extraídos por IA</h1>
          <p className="mt-1 text-ink-soft">
            A IA lê aditivos, termos e observações jurídicas e propõe eventos. Nada muda no contrato até um gestor aprovar.
          </p>
          <p className="mt-1 text-sm text-ink-soft" data-testid="ai-totals">
            Até agora: {summary.extractions} documentos processados, {summary.tokens.toLocaleString('pt-BR')} tokens, custo estimado de US$ {Number(summary.estimatedCostUsd).toFixed(4)}.
            Minutas e respostas: {summary.generations.total} geradas, {summary.generations.tokens.toLocaleString('pt-BR')} tokens, US$ {Number(summary.generations.estimatedCostUsd).toFixed(4)}.
          </p>
        </div>
        <nav aria-label="Filtrar por situação" className="flex flex-wrap rounded-md border border-line bg-surface p-0.5 text-sm">
          {FILTERS.map((f) => (
            <Link
              key={f.status}
              href={`/extractions?status=${f.status}`}
              aria-current={f.status === status ? 'page' : undefined}
              className={`rounded px-3 py-1.5 ${f.status === status ? 'bg-ink text-white' : 'text-ink-soft hover:text-ink'}`}
            >
              {f.label}
            </Link>
          ))}
        </nav>
      </div>
      {list.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface p-5 text-ink-soft">Nenhuma extração nesta situação.</p>
      ) : (
        <div className="space-y-5">
          {list.map((e) => (
            <ExtractionReview key={e.id} ext={e} canApprove={canApprove} />
          ))}
        </div>
      )}
    </div>
  );
}
