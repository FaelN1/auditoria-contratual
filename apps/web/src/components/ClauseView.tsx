import type { ExceptionDetail } from '@/lib/types';

export function ClauseView({ clauses }: { clauses: ExceptionDetail['clauses'] }) {
  if (!clauses.length) {
    return <p className="text-sm text-ink-soft">Esta exceção vem só dos dados de medição e faturamento. Não há cláusula específica vinculada.</p>;
  }
  return (
    <div className="space-y-5" data-testid="clauses">
      {clauses.map((c, i) => (
        <figure key={i}>
          <blockquote className="clause border-l-2 border-stamp pl-4">{c.excerpt}</blockquote>
          <figcaption className="mt-1.5 pl-4 text-xs text-muted">
            {c.source === 'EVENT' ? 'Cláusula de evento aprovado: ' : ''}
            {c.document}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
