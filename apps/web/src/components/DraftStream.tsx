'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { readSse } from '@/lib/sse';

type DraftState = 'waiting' | 'writing' | 'ready' | 'error';

export function DraftStream({ exceptionId }: { exceptionId: string }) {
  const [text, setText] = useState('');
  const [state, setState] = useState<DraftState>('waiting');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const generate = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setText('');
    setError('');
    setState('waiting');
    try {
      const res = await fetch(`/api/bff/exceptions/${exceptionId}/draft`, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`A API respondeu ${res.status}`);
      await readSse(res, (e) => {
        if (e.type === 'chunk') {
          setState('writing');
          setText((t) => t + String(e.text));
        } else if (e.type === 'done') setState('ready');
        else if (e.type === 'error') {
          setError(String(e.message));
          setState('error');
        }
      });
    } catch (e) {
      if (!ctrl.signal.aborted) {
        setError((e as Error).message);
        setState('error');
      }
    }
  }, [exceptionId]);

  useEffect(() => {
    void generate();
    return () => abortRef.current?.abort();
  }, [generate]);

  return (
    <div data-testid="draft" data-state={state} aria-live="polite" aria-busy={state === 'waiting' || state === 'writing'}>
      {state === 'waiting' && (
        <div>
          <p className="mb-3 text-sm text-ink-soft">A IA está redigindo a minuta a partir da memória de cálculo. Os valores ao lado já são definitivos.</p>
          <div className="space-y-2 motion-safe:animate-pulse" aria-hidden>
            {[92, 100, 85, 96, 60].map((w, i) => (
              <div key={i} className="h-3 rounded bg-paper" style={{ width: `${w}%` }} />
            ))}
          </div>
        </div>
      )}
      {(state === 'writing' || state === 'ready') && (
        <div className={`text-sm leading-relaxed whitespace-pre-wrap ${state === 'writing' ? 'caret' : ''}`}>{text}</div>
      )}
      {state === 'error' && (
        <div className="text-sm">
          <p className="text-pencil">{error || 'Não foi possível gerar a minuta.'}</p>
          <button type="button" onClick={generate} className="mt-2 underline underline-offset-4">
            Gerar a minuta de novo
          </button>
        </div>
      )}
      {state === 'ready' && (
        <div className="mt-4 flex gap-4 text-sm">
          <button
            type="button"
            className="underline underline-offset-4"
            onClick={async () => {
              await navigator.clipboard.writeText(text);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? 'Minuta copiada' : 'Copiar minuta'}
          </button>
          <button type="button" onClick={generate} className="text-ink-soft underline underline-offset-4">
            Gerar outra versão
          </button>
        </div>
      )}
      <p className="mt-4 text-xs text-muted">Texto gerado por IA. Revise antes de enviar ao fornecedor.</p>
    </div>
  );
}
