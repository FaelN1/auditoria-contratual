'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { EVENT_TYPE_LABEL, formatBRL, formatDate } from '@/lib/format';
import type { Extraction } from '@/lib/types';

function Highlighted({ text, excerpts }: { text: string; excerpts: string[] }) {
  const ranges = excerpts
    .map((t) => ({ i: text.indexOf(t), t }))
    .filter((r) => r.i >= 0)
    .sort((a, b) => a.i - b.i);
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.i < cursor) continue;
    parts.push(text.slice(cursor, r.i));
    parts.push(
      <mark key={r.i} className="bg-stamp-soft text-ink underline decoration-stamp decoration-2 underline-offset-4">
        {r.t}
      </mark>,
    );
    cursor = r.i + r.t.length;
  }
  parts.push(text.slice(cursor));
  return <p className="clause text-ink-soft">{parts}</p>;
}

export function ExtractionReview({ ext, canApprove }: { ext: Extraction; canApprove: boolean }) {
  const router = useRouter();
  const pending = ext.events.filter((e) => e.status === 'PENDING');
  const [selected, setSelected] = useState<Set<string>>(new Set(pending.map((e) => e.id)));
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const awaitingReview = ext.status === 'PENDING_REVIEW';

  async function decide(decision: 'APPROVE' | 'REJECT') {
    setSubmitting(true);
    setError('');
    const res = await fetch(`/api/bff/extractions/${ext.id}/decision`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ decision, comment: comment.trim() || undefined, approvedEventIds: decision === 'APPROVE' ? [...selected] : undefined }),
    });
    setSubmitting(false);
    if (res.ok) router.refresh();
    else if (res.status === 409) setError('Esta extração já foi revisada por outra pessoa.');
    else if (res.status === 403) setError('Só gestores aprovam eventos que alteram o contrato.');
    else setError(`Não foi possível registrar a revisão (erro ${res.status}).`);
  }

  return (
    <article className="rounded-lg border border-line bg-surface" data-testid="extraction">
      <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="font-semibold">
          {ext.document.fileName} <span className="font-normal text-ink-soft">do contrato {ext.document.contract.contractCode}</span>
        </h2>
        <p className="num text-xs text-muted">
          {ext.provider === 'mock' ? 'Extração simulada' : ext.model}, {ext.inputTokens + ext.outputTokens} tokens, custo estimado US$ {Number(ext.estimatedCostUsd).toFixed(5)}
        </p>
      </header>
      <div className="grid gap-6 p-5 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-medium">Texto do documento</h3>
          <Highlighted text={ext.document.content} excerpts={ext.events.map((e) => e.literalClause ?? '').filter(Boolean)} />
        </div>
        <div>
          <h3 className="mb-2 text-sm font-medium">Eventos propostos pela IA</h3>
          <ul className="space-y-3">
            {ext.events.map((e) => (
              <li key={e.id} className="rounded-md border border-line p-3 text-sm">
                <label className="flex items-start gap-3">
                  {awaitingReview && canApprove && (
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={selected.has(e.id)}
                      onChange={(ev) => {
                        const n = new Set(selected);
                        if (ev.target.checked) n.add(e.id);
                        else n.delete(e.id);
                        setSelected(n);
                      }}
                    />
                  )}
                  <span>
                    <strong>{EVENT_TYPE_LABEL[e.type] ?? e.type}</strong>
                    {e.type === 'SUSPENSION' && ` de ${formatDate(e.effectiveDate)} a ${formatDate(e.endDate)}`}
                    {e.type === 'TERMINATION' && ` com corte em ${formatDate(e.effectiveDate)}`}
                    {e.type === 'EXTENSION' && ` até ${formatDate(e.endDate)}`}
                    {(e.type === 'PRICE_ADJUSTMENT' || e.type === 'VALUE_AMENDMENT') && ` para ${formatBRL(e.amount)} a partir de ${formatDate(e.effectiveDate)}`}
                    <span className="mt-1 block text-xs text-muted">{e.description}</span>
                    {!awaitingReview && <span className="mt-1 block text-xs">{e.status === 'APPROVED' ? 'Aprovado' : e.status === 'REJECTED' ? 'Rejeitado' : 'Pendente'}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {awaitingReview && canApprove && (
            <div className="mt-4">
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Comentário da revisão (opcional)</span>
                <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} className="w-full rounded-md border border-line-strong px-3 py-2" />
              </label>
              <div className="mt-3 flex flex-wrap gap-3">
                <button type="button" disabled={submitting || selected.size === 0} onClick={() => decide('APPROVE')} className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-stamp disabled:opacity-50">
                  Aprovar {selected.size === pending.length ? 'eventos' : `${selected.size} evento(s) selecionado(s)`}
                </button>
                <button type="button" disabled={submitting} onClick={() => decide('REJECT')} className="rounded-md border border-line-strong px-4 py-2 text-sm font-medium hover:border-ink">
                  Rejeitar extração
                </button>
              </div>
              <p className="mt-2 text-xs text-muted">Eventos aprovados passam a valer na auditoria imediatamente.</p>
            </div>
          )}
          {awaitingReview && !canApprove && <p className="mt-4 text-sm text-ink-soft">Só gestores aprovam eventos que alteram o contrato.</p>}
          {ext.events.length === 0 && (
            <p className="mt-1 text-sm text-ink-soft">
              {ext.status === 'DISCARDED_GROUNDING'
                ? 'A IA citou trechos que não estão no documento, ou datas e valores que não aparecem na cláusula citada. Nada foi proposto.'
                : ext.status === 'NO_NEW_EVENTS'
                  ? 'Os eventos deste documento já estão na linha do tempo do contrato.'
                  : ext.error ?? 'Nenhum evento proposto.'}
            </p>
          )}
          {!awaitingReview && ext.reviewedBy && (
            <p className="mt-4 text-sm text-ink-soft">
              Revisado por {ext.reviewedBy}
              {ext.reviewComment ? `: “${ext.reviewComment}”` : '.'}
            </p>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-pencil">
              {error}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
