const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export const formatBRL = (v: string | number | null | undefined) => (v === null || v === undefined ? '—' : brl.format(Number(v)));

export const formatDate = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');

const dateTime = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const p = Object.fromEntries(dateTime.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} às ${p.hour}:${p.minute}`;
}

export const EXCEPTION_TYPE_LABEL: Record<string, string> = {
  PRICE_MISMATCH: 'Preço diferente da LPU',
  QUANTITY_EXCEEDED: 'Quantidade acima da medida',
  OUT_OF_TERM: 'Serviço fora da vigência',
  DURING_SUSPENSION: 'Serviço durante suspensão',
  AFTER_TERMINATION: 'Serviço após o encerramento',
  CEILING_EXCEEDED: 'Teto do contrato excedido',
  INVOICE_WITHOUT_BULLETIN: 'Fatura sem boletim de medição',
  DUPLICATE_BILLING: 'Boletim faturado em duplicidade',
  SLA_DEFLATOR_NOT_APPLIED: 'Desconto de SLA não aplicado',
  TOTAL_AMOUNT_MISMATCH: 'Valor total acima de quantidade × preço',
  EXCESS_REVERSAL: 'Estorno maior que o faturado',
};

export const EXCEPTION_STATUS_LABEL: Record<string, string> = {
  OPEN: 'Em aberto',
  CONFIRMED: 'Confirmada',
  REJECTED: 'Rejeitada',
  RESOLVED: 'Resolvida',
};

export const SEVERITY_LABEL: Record<string, string> = { HIGH: 'Alta', MEDIUM: 'Média', LOW: 'Baixa' };

export const CONTRACT_STATUS_LABEL: Record<string, string> = {
  NOT_STARTED: 'Ainda não iniciado',
  ACTIVE: 'Vigente',
  SUSPENDED: 'Suspenso',
  TERMINATED: 'Encerrado',
  OUT_OF_TERM: 'Fora da vigência',
};

export const EVENT_TYPE_LABEL: Record<string, string> = {
  VALUE_AMENDMENT: 'Aditivo de valor',
  EXTENSION: 'Prorrogação',
  SUSPENSION: 'Suspensão',
  TERMINATION: 'Encerramento antecipado',
  PRICE_ADJUSTMENT: 'Reajuste de preço',
};

export const CATEGORY_LABEL: Record<string, string> = { MANUTENCAO: 'Manutenção', LIMPEZA: 'Limpeza' };

export const REGION_LABEL: Record<string, string> = { SUDESTE: 'Sudeste', SUL: 'Sul' };

export const REASON_LABEL: Record<string, string> = {
  RULE_FALSE_POSITIVE: 'A regra apontou algo que está correto',
  WRONG_SOURCE_DATA: 'O dado de origem está errado',
  CLAUSE_MISREAD: 'A cláusula foi interpretada errado',
  ALREADY_HANDLED: 'Já foi tratado em outro processo',
  OTHER: 'Outro motivo',
};

const num2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function humanize(s: string): string {
  return s
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3/$2/$1')
    .replace(/-?\b\d+\.\d{2}\b/g, (m) => num2.format(Number(m)))
    .replace(/\b(ACTIVE|SUSPENDED|TERMINATED|OUT_OF_TERM|NOT_STARTED)\b/g, (m) => CONTRACT_STATUS_LABEL[m] ?? m);
}
