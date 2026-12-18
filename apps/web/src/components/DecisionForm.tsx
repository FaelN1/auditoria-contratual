'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatDateTime, REASON_LABEL } from '@/lib/format';
import type { ExceptionDetail } from '@/lib/types';

export function DecisionForm({ exception }: { exception: ExceptionDetail }) {
  const router = useRouter();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (exception.status !== 'OPEN') {
    const d = exception.decision;
    return (
      <div className="rounded-md border border-line bg-paper/60 p-4 text-sm" data-testid="recorded-decision">
        <p>
          <strong>{exception.status === 'CONFIRMED' ? 'Exceção confirmada' : exception.status === 'REJECTED' ? 'Exceção rejeitada' : 'Exceção resolvida pela reauditoria'}</strong>
          {exception.decidedBy ? ` por ${exception.decidedBy} em ${formatDateTime(exception.decidedAt)}` : ''}.
        </p>
        {d?.reason && <p className="mt-1">Motivo: {REASON_LABEL[d.reason] ?? d.reason}</p>}
        {d?.comment && <p className="mt-1 text-ink-soft">“{d.comment}”</p>}
      </div>
    );
  }

  async function submit(decision: 'CONFIRM' | 'REJECT') {
    setSubmitting(true);
    setError('');
    const res = await fetch(`/api/bff/exceptions/${exception.id}/decision`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        decision,
        reason: decision === 'REJECT' ? reason || undefined : undefined,
        comment: comment.trim() || undefined,
        expectedVersion: exception.version,
      }),
    });
    setSubmitting(false);
    if (res.ok) {
      router.refresh();
      return;
    }
    if (res.status === 409) setError('Outra pessoa já decidiu esta exceção. Recarregue a página para ver a decisão.');
    else if (res.status === 400) {
      const body = await res.json().catch(() => ({}));
      setError(body?.errors?.map((e: { msg: string }) => e.msg).join('. ') || 'Preencha os campos obrigatórios.');
    } else setError(`Não foi possível registrar a decisão (erro ${res.status}).`);
  }

  return (
    <div className="rounded-md border border-line p-4" data-testid="decision-form">
      <p className="mb-3 text-sm text-ink-soft">Sua decisão fica registrada na trilha de auditoria.</p>
      {!rejecting ? (
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={submitting} onClick={() => submit('CONFIRM')} className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-stamp disabled:opacity-60">
            Confirmar exceção
          </button>
          <button type="button" onClick={() => setRejecting(true)} className="rounded-md border border-line-strong px-4 py-2 text-sm font-medium hover:border-ink">
            Rejeitar exceção
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit('REJECT');
          }}
        >
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Por que esta exceção não procede?</legend>
            <div className="space-y-1.5">
              {Object.entries(REASON_LABEL).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="reason" value={k} checked={reason === k} onChange={() => setReason(k)} required />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="mt-3 block text-sm">
            <span className="mb-1 block font-medium">Comentário {reason === 'OTHER' ? '(obrigatório)' : '(opcional)'}</span>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={3}
              minLength={reason === 'OTHER' ? 10 : undefined}
              required={reason === 'OTHER'}
              className="w-full rounded-md border border-line-strong px-3 py-2"
            />
          </label>
          <div className="mt-3 flex gap-3">
            <button type="submit" disabled={submitting} className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-stamp disabled:opacity-60">
              Enviar rejeição
            </button>
            <button type="button" onClick={() => setRejecting(false)} className="px-2 text-sm text-ink-soft underline underline-offset-4">
              Voltar
            </button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-pencil">
          {error}
        </p>
      )}
    </div>
  );
}
