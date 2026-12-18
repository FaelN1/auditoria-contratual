import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="max-w-prose">
      <h1 className="text-2xl font-semibold">Contrato não encontrado</h1>
      <p className="mt-2 text-ink-soft">Ele não existe ou pertence a uma regional que você não acompanha.</p>
      <Link href="/exceptions" className="mt-4 inline-block underline underline-offset-4">
        Voltar para as exceções
      </Link>
    </div>
  );
}
