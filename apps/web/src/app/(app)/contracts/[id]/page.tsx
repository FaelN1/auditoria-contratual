import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AskPanel } from '@/components/AskPanel';
import { Severity, StatusBadge } from '@/components/Badges';
import { CalcMemory } from '@/components/CalcMemory';
import { ClauseView } from '@/components/ClauseView';
import { DecisionForm } from '@/components/DecisionForm';
import { DraftStream } from '@/components/DraftStream';
import { Timeline } from '@/components/Timeline';
import { ApiError, apiServer } from '@/lib/api';
import { CATEGORY_LABEL, EVENT_TYPE_LABEL, EXCEPTION_TYPE_LABEL, formatBRL, formatDate, REGION_LABEL } from '@/lib/format';
import type { ExceptionDetail, ExceptionRow, Timeline as TimelineData } from '@/lib/types';

async function orNotFound<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
}

export default async function ContractPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ exception?: string; servicePeriod?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const exceptions = await orNotFound(apiServer<ExceptionRow[]>(`/exceptions?contract=${encodeURIComponent(id)}`));
  const defaultId = exceptions.find((e) => e.status === 'OPEN')?.id ?? exceptions[0]?.id;
  const load = (exId: string) => orNotFound(apiServer<ExceptionDetail>(`/exceptions/${exId}`));
  let exception = sp.exception ? await load(sp.exception) : defaultId ? await load(defaultId) : null;
  if (exception && exception.contract.contractCode !== decodeURIComponent(id) && exception.contract.id !== id) {
    exception = defaultId ? await load(defaultId) : null;
  }
  const servicePeriod = sp.servicePeriod ?? exception?.servicePeriod ?? undefined;
  const tl = await orNotFound(
    apiServer<TimelineData>(`/contracts/${encodeURIComponent(id)}/timeline${servicePeriod ? `?servicePeriod=${servicePeriod}` : ''}`),
  );
  const { contract, balance } = tl;
  const negativeBalance = Number(balance.balance) < 0;

  const citationLabels: Record<string, string> = {
    ...Object.fromEntries(tl.events.map((e) => [`event:${e.id}`, `${EVENT_TYPE_LABEL[e.type] ?? e.type} de ${formatDate(e.effectiveDate)}`])),
    ...Object.fromEntries(
      exceptions.map((e) => [`exception:${e.key}`, `${EXCEPTION_TYPE_LABEL[e.type] ?? e.type} (${e.bulletinId ?? e.miroDocNumber ?? contract.contractCode})`]),
    ),
  };

  return (
    <div className="space-y-6">
      <div>
        <nav aria-label="Caminho" className="mb-2 text-sm text-ink-soft">
          <Link href="/exceptions" className="underline-offset-4 hover:underline">
            Exceções
          </Link>{' '}
          / {contract.contractCode}
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Contrato {contract.contractCode}</h1>
            <p className="mt-1 text-ink-soft">
              {CATEGORY_LABEL[contract.category] ?? contract.category}, Regional {REGION_LABEL[contract.region] ?? contract.region}. Vigência original de{' '}
              {formatDate(contract.startDate)} a {formatDate(contract.originalEndDate)}.
            </p>
          </div>
          <dl className="flex gap-8 text-right" data-testid="balance">
            <div>
              <dt className="text-sm text-ink-soft">Teto com aditivos</dt>
              <dd className="num text-lg font-medium">{formatBRL(balance.ceiling)}</dd>
            </div>
            <div>
              <dt className="text-sm text-ink-soft">Faturado líquido</dt>
              <dd className="num text-lg font-medium">{formatBRL(balance.consumed)}</dd>
            </div>
            <div>
              <dt className="text-sm text-ink-soft">Saldo</dt>
              <dd className={`num text-lg font-semibold ${negativeBalance ? 'text-pencil' : ''}`}>{formatBRL(balance.balance)}</dd>
            </div>
          </dl>
        </div>
      </div>

      <Timeline data={tl} exceptionId={exception?.id} />

      {exception ? (
        <section aria-labelledby="exception-title" className="rounded-lg border border-line bg-surface">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line p-5">
            <div>
              <h2 id="exception-title" className="text-xl font-semibold">
                {EXCEPTION_TYPE_LABEL[exception.type] ?? exception.type}
              </h2>
              <p className="mt-1 text-ink-soft">
                {exception.bulletinId ? `Boletim ${exception.bulletinId}` : exception.miroDocNumber ? `Documento SAP ${exception.miroDocNumber}` : 'Contrato inteiro'}
                {exception.servicePeriod ? `, serviço executado em ${formatDate(exception.servicePeriod)}` : ''}
                {exception.contractVersion ? `, versão v${exception.contractVersion} do contrato` : ''}.
              </p>
            </div>
            <div className="flex items-center gap-4">
              <Severity value={exception.severity} />
              <StatusBadge status={exception.status} />
              <div className="text-right">
                <div className="text-sm text-ink-soft">Impacto</div>
                <div className={`num text-2xl font-semibold ${Number(exception.impactAmount) > 0 ? 'text-pencil' : 'text-ok'}`} data-testid="impact">
                  {formatBRL(exception.impactAmount)}
                </div>
              </div>
            </div>
          </header>

          <div className="grid lg:grid-cols-3">
            <div className="border-b border-line p-5 lg:border-r lg:border-b-0">
              <h3 className="mb-1 font-semibold">Memória de cálculo</h3>
              <p className="mb-4 text-xs text-muted">Calculada pelo motor de regras, sem IA.</p>
              <CalcMemory steps={exception.calcMemory} />
            </div>
            <div className="border-b border-line p-5 lg:border-r lg:border-b-0">
              <h3 className="mb-1 font-semibold">O que diz o contrato</h3>
              <p className="mb-4 text-xs text-muted">Trecho literal dos documentos do GED.</p>
              <ClauseView clauses={exception.clauses} />
            </div>
            <div className="p-5">
              <h3 className="mb-1 font-semibold">Minuta de notificação</h3>
              <p className="mb-4 text-xs text-muted">Rascunho para o fornecedor.</p>
              <DraftStream key={exception.id} exceptionId={exception.id} />
            </div>
          </div>

          <div className="border-t border-line p-5">
            <DecisionForm exception={exception} />
          </div>
        </section>
      ) : (
        <p className="rounded-lg border border-line bg-surface p-5 text-ink-soft">Nenhuma exceção encontrada para este contrato.</p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <section aria-labelledby="other-exceptions-title" className="rounded-lg border border-line bg-surface p-5">
          <h2 id="other-exceptions-title" className="mb-3 text-lg font-semibold">
            Exceções deste contrato
          </h2>
          <ul className="divide-y divide-line">
            {exceptions.map((e) => {
              const active = e.id === exception?.id;
              return (
                <li key={e.id}>
                  <Link
                    href={`/contracts/${contract.contractCode}?exception=${e.id}${e.servicePeriod ? `&servicePeriod=${e.servicePeriod}` : ''}`}
                    aria-current={active ? 'true' : undefined}
                    className={`flex items-center justify-between gap-3 py-2.5 text-sm ${active ? 'font-semibold text-stamp' : 'hover:text-stamp'}`}
                  >
                    <span>
                      {EXCEPTION_TYPE_LABEL[e.type] ?? e.type}
                      <span className="block text-xs font-normal text-muted">{e.bulletinId ?? e.miroDocNumber ?? 'Contrato inteiro'}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="num">{formatBRL(e.impactAmount)}</span>
                      <StatusBadge status={e.status} />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
        <AskPanel contractCode={contract.contractCode} citationLabels={citationLabels} />
      </div>
    </div>
  );
}
