import { LoginForm } from './LoginForm';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const { expired } = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight">Auditoria de Contratos</h1>
        <p className="mb-8 mt-2 text-ink-soft">
          Confira medições e faturas do SAP contra a versão do contrato vigente na data do serviço.
        </p>
        <LoginForm expired={expired === '1'} />
      </div>
    </main>
  );
}
