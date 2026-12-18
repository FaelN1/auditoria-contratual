import Link from 'next/link';
import { logoutAction } from '@/app/login/actions';
import { REGION_LABEL } from '@/lib/format';
import type { User } from '@/lib/types';

const ROLE_LABEL: Record<string, string> = { AUDITOR: 'Auditor', MANAGER: 'Gestor', ADMIN: 'Administrador' };

export function AppShell({ user, children }: { user: User; children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-8 gap-y-2 px-6 py-3">
          <Link href="/exceptions" className="font-semibold tracking-tight">
            Auditoria de Contratos
          </Link>
          <nav aria-label="Principal" className="flex gap-5 text-sm">
            <Link href="/exceptions" className="text-ink-soft hover:text-ink">
              Exceções
            </Link>
            <Link href="/extractions" className="text-ink-soft hover:text-ink">
              Eventos extraídos por IA
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-4 text-sm">
            <span className="text-ink-soft" data-testid="user">
              {user.name}, {ROLE_LABEL[user.role]} ({user.regions.map((r) => REGION_LABEL[r] ?? r).join(' e ')})
            </span>
            <form action={logoutAction}>
              <button type="submit" className="text-ink-soft underline-offset-4 hover:text-ink hover:underline">
                Sair
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] px-6 py-8">{children}</main>
    </div>
  );
}
