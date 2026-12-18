'use client';

import { useActionState } from 'react';
import { loginAction, LoginState } from './actions';

const DEMO = [
  { email: 'ana@sudeste.local', who: 'Ana, auditora da Regional Sudeste' },
  { email: 'bruno@sul.local', who: 'Bruno, auditor da Regional Sul' },
  { email: 'gestor@corp.local', who: 'Gestora, aprova eventos das duas regionais' },
];

export function LoginForm({ expired }: { expired: boolean }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  return (
    <form action={action} className="space-y-5">
      {expired && !state.error && <p className="text-sm text-wait">Sua sessão expirou. Entre novamente.</p>}
      <label className="block">
        <span className="mb-1 block text-sm font-medium">E-mail</span>
        <input
          name="email"
          type="email"
          required
          defaultValue="ana@sudeste.local"
          autoComplete="username"
          className="w-full rounded-md border border-line-strong bg-surface px-3 py-2"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Senha</span>
        <input
          name="password"
          type="password"
          required
          defaultValue="senha123"
          autoComplete="current-password"
          className="w-full rounded-md border border-line-strong bg-surface px-3 py-2"
        />
      </label>
      {state.error && (
        <p role="alert" className="text-sm text-pencil">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-ink px-4 py-2.5 font-medium text-white hover:bg-stamp disabled:opacity-60"
      >
        {pending ? 'Entrando…' : 'Entrar'}
      </button>
      <details className="text-sm text-ink-soft">
        <summary className="cursor-pointer">Usuários de demonstração (senha senha123)</summary>
        <ul className="mt-2 space-y-1">
          {DEMO.map((d) => (
            <li key={d.email}>
              <span className="font-medium text-ink">{d.email}</span>: {d.who}
            </li>
          ))}
        </ul>
      </details>
    </form>
  );
}
