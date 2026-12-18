'use client';

import { useRef, useState } from 'react';
import { readSse } from '@/lib/sse';

const SUGGESTIONS = ['Qual o saldo do contrato?', 'O contrato está vigente? Houve prorrogação?', 'Quais exceções estão em aberto?'];
const CITATION = /\s*\[(event|exception):[^\]\s]+\]/g;

type Citation = { type: string; id: string };

export function AskPanel({ contractCode, citationLabels }: { contractCode: string; citationLabels: Record<string, string> }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [citations, setCitations] = useState<Citation[]>([]);
  const [state, setState] = useState<'idle' | 'thinking' | 'writing' | 'error'>('idle');
  const abortRef = useRef<AbortController | null>(null);

  async function ask(q: string) {
    if (q.trim().length < 3) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setAnswer('');
    setCitations([]);
    setState('thinking');
    try {
      const res = await fetch(`/api/bff/contracts/${contractCode}/ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: q }),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error();
      await readSse(res, (e) => {
        if (e.type === 'chunk') {
          setState('writing');
          setAnswer((t) => t + String(e.text));
        } else if (e.type === 'done') {
          setCitations((e.citations as Citation[]) ?? []);
          setState('idle');
        } else if (e.type === 'error') {
          setAnswer(String(e.message));
          setState('error');
        }
      });
    } catch {
      if (!ctrl.signal.aborted) {
        setAnswer('Não foi possível obter a resposta agora.');
        setState('error');
      }
    }
  }

  return (
    <section aria-labelledby="ask-title" className="rounded-lg border border-line bg-surface p-5">
      <h2 id="ask-title" className="text-lg font-semibold">
        Pergunte sobre este contrato
      </h2>
      <p className="mt-1 mb-3 text-sm text-ink-soft">A resposta usa só os dados consolidados deste contrato e indica as fontes.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
        className="flex gap-2"
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ex.: o serviço de maio estava coberto pelo contrato?"
          aria-label="Pergunta"
          className="min-w-0 flex-1 rounded-md border border-line-strong px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-stamp">
          Perguntar
        </button>
      </form>
      <div className="mt-2 flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setQuestion(s);
              void ask(s);
            }}
            className="rounded-full border border-line px-3 py-1 text-xs text-ink-soft hover:border-ink hover:text-ink"
          >
            {s}
          </button>
        ))}
      </div>
      {state === 'thinking' && <p className="mt-4 text-sm text-ink-soft">Consultando os dados do contrato…</p>}
      {answer && (
        <div aria-live="polite" className={`mt-4 text-sm leading-relaxed whitespace-pre-wrap ${state === 'error' ? 'text-pencil' : ''} ${state === 'writing' ? 'caret' : ''}`}>
          {answer.replace(CITATION, '')}
        </div>
      )}
      {citations.length > 0 && (
        <div className="mt-3 border-t border-line pt-2 text-xs text-ink-soft">
          <span className="font-medium text-ink">Fontes:</span>{' '}
          {citations.map((c) => citationLabels[`${c.type}:${c.id}`] ?? c.id).join('; ')}
        </div>
      )}
    </section>
  );
}
