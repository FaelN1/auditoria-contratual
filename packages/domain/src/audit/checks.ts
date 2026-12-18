import { computeBalance, signedAmount } from '../balance';
import { ContractState, ContractStatus, resolveContractState } from '../contract-state';
import { resolveUnitPrice } from '../lpu';
import { Decimal, money, roundMoney, sum } from '../money';
import { AuditCheck, AuditInput, CalcStep, ExceptionType, Finding, FinancialMovement, MovementType, Severity } from './types';

const fmt = (d: Decimal) => roundMoney(d).toFixed(2);
const sign = (m: FinancialMovement) => (m.type === 'REVERSAL' ? -1 : 1);

const MOVEMENT_LABEL: Record<MovementType, string> = { INVOICE: 'FATURA', REVERSAL: 'ESTORNO' };

function finding(
  type: ExceptionType,
  ref: string,
  severity: Severity,
  impact: Decimal,
  calcMemory: CalcStep[],
  extra: Partial<Finding> = {},
): Finding {
  return {
    type,
    key: `${type}:${ref}`,
    severity,
    servicePeriod: null,
    bulletinId: null,
    miroDocNumber: null,
    impactAmount: fmt(impact),
    contractVersion: null,
    calcMemory,
    ...extra,
  };
}

function movementsByBulletin(input: AuditInput): Map<string, FinancialMovement[]> {
  const known = new Set(input.measurements.map((m) => m.bulletinId));
  const map = new Map<string, FinancialMovement[]>();
  for (const mv of input.movements) {
    if (mv.bulletinRefId && known.has(mv.bulletinRefId)) {
      const list = map.get(mv.bulletinRefId) ?? [];
      list.push(mv);
      map.set(mv.bulletinRefId, list);
    }
  }
  return map;
}

const TERM_VIOLATIONS: Partial<Record<ContractStatus, { type: ExceptionType; text: string }>> = {
  NOT_STARTED: { type: 'OUT_OF_TERM', text: 'Serviço executado antes do início do contrato' },
  OUT_OF_TERM: { type: 'OUT_OF_TERM', text: 'Serviço executado após o fim da vigência' },
  SUSPENDED: { type: 'DURING_SUSPENSION', text: 'Serviço executado durante suspensão contratual' },
  TERMINATED: { type: 'AFTER_TERMINATION', text: 'Serviço executado após a data de corte do encerramento' },
};

function stateSteps(s: ContractState): CalcStep[] {
  const steps: CalcStep[] = [
    { description: 'Versão contratual vigente na competência', value: `v${s.version}` },
    { description: 'Status do contrato na competência', value: s.status },
    { description: 'Fim de vigência considerado', value: s.currentEndDate },
  ];
  if (s.cutoffDate) steps.push({ description: 'Data de corte (encerramento)', value: s.cutoffDate });
  if (s.activeSuspension)
    steps.push({
      description: 'Suspensão ativa',
      value: `${s.activeSuspension.effectiveDate} a ${s.activeSuspension.endDate ?? 'indeterminado'}`,
      source: `event#${s.activeSuspension.id}`,
    });
  return steps;
}

export const measurementChecks: AuditCheck = (input) => {
  const out: Finding[] = [];
  const grouped = movementsByBulletin(input);

  for (const m of input.measurements) {
    const movs = grouped.get(m.bulletinId);
    if (!movs?.length) continue;

    const state = resolveContractState(input.base, input.events, m.executionDate);
    const ctx: Partial<Finding> = { servicePeriod: m.executionDate, bulletinId: m.bulletinId, contractVersion: state.version };
    const net = sum(movs.map(signedAmount));
    const baseSteps: CalcStep[] = [
      { description: 'Competência (data de execução)', value: m.executionDate, source: `tb_medicoes_campo#${m.bulletinId}` },
      { description: 'Data de aprovação em campo (não define preço)', value: m.approvalDate },
    ];

    const violation = TERM_VIOLATIONS[state.status];
    if (violation) {
      const eventIds = [state.activeSuspension?.id, state.appliedEvents.find((e) => e.type === 'TERMINATION')?.id]
        .filter((x): x is string => Boolean(x));
      out.push(
        finding(violation.type, m.bulletinId, 'HIGH', net, [
          ...baseSteps,
          ...stateSteps(state),
          { description: violation.text, value: 'irregular' },
          { description: 'Valor líquido faturado do boletim (faturas − estornos)', value: fmt(net) },
        ], { ...ctx, eventIds }),
      );
      continue;
    }

    const measuredQty = money(m.quantity);
    const invoices = movs.filter((x) => x.type === 'INVOICE');
    const reversals = movs.filter((x) => x.type === 'REVERSAL');
    const netQty = sum(movs.map((x) => money(x.quantity).times(sign(x))));

    if (net.isNegative() || netQty.isNegative()) {
      out.push(
        finding('EXCESS_REVERSAL', m.bulletinId, 'MEDIUM', net, [
          ...baseSteps,
          ...movs.map((x) => ({ description: `${MOVEMENT_LABEL[x.type]} ${x.miroDocNumber} emitida em ${x.issueDate}`, value: fmt(signedAmount(x)), source: `tb_faturas_sap#${x.miroDocNumber}` })),
          { description: 'Quantidade líquida faturada', value: netQty.toString() },
          { description: 'Valor líquido (estornos maiores que faturas)', value: fmt(net) },
        ], ctx),
      );
      continue;
    }

    const price = resolveUnitPrice(input.prices, m.item, m.executionDate);
    const priceSteps: CalcStep[] = [...baseSteps, ...stateSteps(state)];
    let priceCorrect = true;
    if (!price) {
      priceCorrect = false;
      out.push(
        finding('PRICE_MISMATCH', m.bulletinId, 'HIGH', net, [
          ...priceSteps,
          { description: `Sem LPU vigente para o item ${m.item} na competência`, value: '—' },
        ], ctx),
      );
    } else {
      const due = money(price.unitPrice);
      const diff = sum(movs.map((x) => money(x.unitPrice).minus(due).times(x.quantity).times(sign(x))));
      priceSteps.push({
        description: `Preço LPU vigente (item ${m.item}, aditivo ${price.amendmentNumber ?? '—'}, desde ${price.validFrom})`,
        value: fmt(due),
        source: `tb_itens_lpu_origem#id_seq=${price.seqId}`,
      });
      if (!diff.isZero()) {
        priceCorrect = false;
        for (const x of movs)
          priceSteps.push({
            description: `${MOVEMENT_LABEL[x.type]} ${x.miroDocNumber}: ${x.quantity} × ${fmt(money(x.unitPrice))}`,
            value: fmt(money(x.unitPrice).minus(due).times(x.quantity).times(sign(x))),
            source: `tb_faturas_sap#${x.miroDocNumber}`,
          });
        priceSteps.push({ description: 'Diferença líquida (cobrado − devido)', value: fmt(diff) });
        out.push(finding('PRICE_MISMATCH', m.bulletinId, diff.isPositive() ? 'HIGH' : 'MEDIUM', diff, priceSteps, ctx));
      }
    }

    const qtyExceeded = netQty.gt(measuredQty);
    const surplusInvoices = invoices.length - reversals.length - 1;
    if (qtyExceeded && surplusInvoices > 0) {
      const impact = net.times(surplusInvoices).div(invoices.length - reversals.length);
      out.push(
        finding('DUPLICATE_BILLING', m.bulletinId, 'HIGH', impact, [
          ...baseSteps,
          { description: 'Faturas vinculadas ao boletim', value: String(invoices.length), source: invoices.map((f) => f.miroDocNumber).join(', ') },
          { description: 'Estornos vinculados ao boletim', value: String(reversals.length) },
          { description: 'Quantidade medida', value: measuredQty.toString() },
          { description: 'Quantidade líquida faturada', value: netQty.toString() },
          { description: 'Valor estimado em duplicidade', value: fmt(impact) },
        ], ctx),
      );
    } else if (qtyExceeded) {
      const unit = price ? money(price.unitPrice) : money(0);
      const impact = netQty.minus(measuredQty).times(unit);
      out.push(
        finding('QUANTITY_EXCEEDED', m.bulletinId, 'HIGH', impact, [
          ...baseSteps,
          { description: 'Quantidade medida', value: measuredQty.toString(), source: `tb_medicoes_campo#${m.bulletinId}` },
          { description: 'Quantidade líquida faturada', value: netQty.toString() },
          { description: 'Excedente × preço vigente', value: fmt(impact) },
        ], ctx),
      );
    }

    if (price && priceCorrect && !qtyExceeded) {
      const factor = input.rules.slaFactor(money(m.slaPct));
      const totalDue = roundMoney(netQty.times(price.unitPrice).times(factor));
      const impact = net.minus(totalDue);
      if (impact.gt('0.01')) {
        const type: ExceptionType = factor.lt(1) ? 'SLA_DEFLATOR_NOT_APPLIED' : 'TOTAL_AMOUNT_MISMATCH';
        out.push(
          finding(type, m.bulletinId, 'MEDIUM', impact, [
            ...baseSteps,
            { description: `SLA atingido (meta ${input.rules.slaTarget.toString()}%)`, value: `${m.slaPct}%` },
            { description: `Fator de SLA (regra da categoria ${input.base.category})`, value: factor.toString() },
            { description: `Valor devido = ${netQty} × ${fmt(money(price.unitPrice))} × ${factor}`, value: fmt(totalDue) },
            { description: 'Valor líquido faturado', value: fmt(net) },
            { description: 'Cobrado a maior', value: fmt(impact) },
          ], ctx),
        );
      }
    }
  }
  return out;
};

export const unlinkedMovementsCheck: AuditCheck = (input) => {
  const known = new Set(input.measurements.map((m) => m.bulletinId));
  const byMiro = new Map<string, FinancialMovement[]>();
  for (const mv of input.movements) {
    if (mv.bulletinRefId && known.has(mv.bulletinRefId)) continue;
    const list = byMiro.get(mv.miroDocNumber) ?? [];
    list.push(mv);
    byMiro.set(mv.miroDocNumber, list);
  }
  return [...byMiro.entries()].map(([miro, movs]) => {
    const net = sum(movs.map(signedAmount));
    return finding('INVOICE_WITHOUT_BULLETIN', miro, 'LOW', net, [
      ...movs.map((x) => ({
        description: `${MOVEMENT_LABEL[x.type]} emitida em ${x.issueDate} ${x.bulletinRefId ? `com boletim desconhecido ${x.bulletinRefId}` : 'sem boletim'}`,
        value: fmt(signedAmount(x)),
        source: `tb_faturas_sap#${x.miroDocNumber}`,
      })),
      { description: 'Aguardando boletim de campo para conciliação', value: fmt(net) },
    ], { miroDocNumber: miro });
  });
};

export const balanceCheck: AuditCheck = (input) => {
  const state = resolveContractState(input.base, input.events, input.base.startDate);
  const b = computeBalance(state.ceiling, input.movements);
  if (!b.balance.isNegative()) return [];
  const amendments = input.events.filter((e) => e.type === 'VALUE_AMENDMENT');
  return [
    finding('CEILING_EXCEEDED', input.base.contractCode, 'HIGH', b.balance.negated(), [
      { description: 'Teto inicial', value: fmt(money(input.base.initialCeiling)), source: 'tb_contratos_mestre#vl_teto_inicial' },
      ...amendments.map((a) => ({ description: `Aditivo de valor (${a.effectiveDate})`, value: fmt(money(a.amount ?? 0)), source: `event#${a.id}` })),
      { description: 'Teto total', value: fmt(b.ceiling) },
      { description: 'Total faturado', value: fmt(b.invoiced) },
      { description: 'Total estornado', value: fmt(b.reversed) },
      { description: 'Saldo', value: fmt(b.balance) },
    ], { eventIds: amendments.map((a) => a.id) }),
  ];
};

export const CORE_CHECKS: AuditCheck[] = [measurementChecks, unlinkedMovementsCheck, balanceCheck];
