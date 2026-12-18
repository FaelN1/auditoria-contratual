export const brl = (v: string) =>
  Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });

export const brDate = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '—');

export const TYPE_DESCRIPTION: Record<string, string> = {
  PRICE_MISMATCH: 'cobrança com preço unitário divergente da LPU vigente na competência',
  QUANTITY_EXCEEDED: 'quantidade faturada superior à quantidade medida em campo',
  OUT_OF_TERM: 'serviço executado fora da vigência contratual',
  DURING_SUSPENSION: 'serviço executado durante período de suspensão contratual',
  AFTER_TERMINATION: 'serviço executado após a data de corte do encerramento antecipado',
  CEILING_EXCEEDED: 'faturamento acumulado acima do teto contratual',
  INVOICE_WITHOUT_BULLETIN: 'faturamento sem boletim de medição vinculado',
  DUPLICATE_BILLING: 'faturamento em duplicidade do mesmo boletim',
  SLA_DEFLATOR_NOT_APPLIED: 'faturamento sem aplicação do deflator de SLA',
  TOTAL_AMOUNT_MISMATCH: 'valor total faturado acima de quantidade × preço unitário vigente',
  EXCESS_REVERSAL: 'estorno superior ao valor faturado do boletim',
};

const num2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const humanize = (s: string) =>
  s.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3/$2/$1').replace(/-?\b\d+\.\d{2}\b/g, (m) => num2.format(Number(m)));

export const CATEGORY_LABEL: Record<string, string> = { MANUTENCAO: 'Manutenção', LIMPEZA: 'Limpeza' };
export const REGION_LABEL: Record<string, string> = { SUDESTE: 'Sudeste', SUL: 'Sul' };

export const STATUS_LABEL: Record<string, string> = {
  NOT_STARTED: 'não iniciado',
  ACTIVE: 'vigente',
  SUSPENDED: 'suspenso',
  TERMINATED: 'encerrado',
  OUT_OF_TERM: 'fora da vigência',
};

export const EVENT_LABEL: Record<string, string> = {
  VALUE_AMENDMENT: 'Aditivo de valor',
  EXTENSION: 'Prorrogação',
  SUSPENSION: 'Suspensão',
  TERMINATION: 'Encerramento',
  PRICE_ADJUSTMENT: 'Reajuste de LPU',
};
