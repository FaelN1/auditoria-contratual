import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { InvalidDateError, MovementType, parseBrDate } from '@dt/domain';
import { logger } from '../common/logger';
import { PrismaService } from '../prisma/prisma.service';
import { BalanceService } from './balance.service';
import { SourceContractRow, SourceInvoiceRow, SourceRepository } from './source.repository';

export type { SourceInvoiceRow } from './source.repository';

export interface IngestionError {
  table: string;
  key: string;
  reason: string;
}

export interface IngestionReport {
  contracts: number;
  lpu: number;
  measurements: number;
  newMovements: number;
  ignoredMovements: number;
  documents: number;
  errors: IngestionError[];
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

const MOVEMENT_TYPE: Record<SourceInvoiceRow['tp_movimento'], MovementType> = { FATURA: 'INVOICE', ESTORNO: 'REVERSAL' };

const CONTRACT_NOT_INGESTED = 'contrato não ingerido';

@Injectable()
export class IngestionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly source: SourceRepository,
    private readonly balance: BalanceService,
  ) {}

  async runAll(): Promise<IngestionReport> {
    const report: IngestionReport = {
      contracts: 0,
      lpu: 0,
      measurements: 0,
      newMovements: 0,
      ignoredMovements: 0,
      documents: 0,
      errors: [],
    };
    const ids = await this.ingestContracts(report);
    await this.ingestLpu(ids, report);
    await this.ingestMeasurements(ids, report);
    await this.ingestInvoices(ids, report);
    await this.ingestDocuments(ids, report);
    logger.info({ report: { ...report, errors: report.errors.length } }, 'ingestion finished');
    return report;
  }

  async ingestMovement(row: SourceInvoiceRow, ordinal = 0): Promise<'NEW' | 'DUPLICATE'> {
    const contract = await this.prisma.contract.findUnique({ where: { contractCode: row.cd_contrato } });
    if (!contract) throw new Error(`Contract ${row.cd_contrato} not ingested`);
    const key = sha256(
      [row.nr_doc_miro, row.cd_contrato, row.id_boletim_ref ?? '', row.tp_movimento, row.dt_emissao_nf,
        row.qtd_faturada, row.vl_unitario_cobrado, row.vl_total_movimento, ordinal].join('|'),
    );
    const type = MOVEMENT_TYPE[row.tp_movimento];
    const total = new Prisma.Decimal(row.vl_total_movimento).abs();
    const signedAmount = type === 'REVERSAL' ? total.negated() : total;

    return this.prisma.$transaction(
      async (tx) => {
        const { count } = await tx.financialMovement.createMany({
          data: [{
            idempotencyKey: key,
            contractId: contract.id,
            miroDocNumber: row.nr_doc_miro,
            bulletinRefId: row.id_boletim_ref,
            type,
            issueDate: row.dt_emissao_nf,
            quantity: row.qtd_faturada,
            unitPrice: row.vl_unitario_cobrado,
            totalAmount: total,
            signedAmount,
          }],
          skipDuplicates: true,
        });
        if (count === 0) return 'DUPLICATE' as const;
        await this.balance.applyMovement(tx, contract.id, signedAmount);
        return 'NEW' as const;
      },
      { maxWait: 15000, timeout: 15000 },
    );
  }

  private async ingestContracts(report: IngestionReport): Promise<Map<string, string>> {
    const ids = new Map<string, string>();
    for (const row of await this.source.contracts()) {
      try {
        const id = await this.ingestContract(row);
        ids.set(row.cd_contrato, id);
        report.contracts += 1;
      } catch (e) {
        report.errors.push({ table: 'tb_contratos_mestre', key: row.cd_contrato, reason: (e as Error).message });
        if (!(e instanceof InvalidDateError)) logger.error({ err: e, contractCode: row.cd_contrato }, 'failed to ingest contract');
      }
    }
    return ids;
  }

  async ingestContract(row: SourceContractRow): Promise<string> {
    const startDate = parseBrDate(row.dt_inicio_orig);
    const originalEndDate = parseBrDate(row.dt_fim_orig);
    const extension = row.dt_prorrogacao_fim ? parseBrDate(row.dt_prorrogacao_fim) : null;

    return this.prisma.$transaction(async (tx) => {
      const data = {
        category: row.cd_categoria,
        region: row.cd_regional,
        startDate,
        originalEndDate,
        initialCeiling: row.vl_teto_inicial,
        legalNotes: row.ds_obs_juridica,
      };
      const contract = await tx.contract.upsert({
        where: { contractCode: row.cd_contrato },
        update: data,
        create: { contractCode: row.cd_contrato, ...data },
      });

      const base = { contractId: contract.id, source: 'SAP' as const, status: 'APPROVED' };
      const slots: { prefix: string; desired: Prisma.ContractEventUncheckedCreateInput | null }[] = [
        ...([['1', row.vl_aditivo_1], ['2', row.vl_aditivo_2]] as const).map(([n, v]) => {
          const prefix = `SAP:${row.cd_contrato}:AMENDMENT_${n}:`;
          return {
            prefix,
            desired:
              v === null || v === undefined
                ? null
                : {
                    ...base,
                    type: 'VALUE_AMENDMENT',
                    effectiveDate: startDate,
                    amount: v,
                    description: `Aditivo de valor nº ${n} (tb_contratos_mestre.vl_aditivo_${n})`,
                    sourceKey: `${prefix}${v}`,
                  },
          };
        }),
        {
          prefix: `SAP:${row.cd_contrato}:EXTENSION:`,
          desired:
            extension && extension !== originalEndDate
              ? {
                  ...base,
                  type: 'EXTENSION',
                  effectiveDate: originalEndDate,
                  endDate: extension,
                  description: 'Prorrogação de prazo (tb_contratos_mestre.dt_prorrogacao_fim)',
                  sourceKey: `SAP:${row.cd_contrato}:EXTENSION:${extension}`,
                }
              : null,
        },
      ];
      for (const { prefix, desired } of slots) {
        const existing = await tx.contractEvent.findMany({ where: { contractId: contract.id, sourceKey: { startsWith: prefix } } });
        for (const e of existing) {
          const status = desired && e.sourceKey === desired.sourceKey ? 'APPROVED' : 'SUPERSEDED';
          if (e.status !== status) await tx.contractEvent.update({ where: { id: e.id }, data: { status } });
        }
        if (desired && !existing.some((e) => e.sourceKey === desired.sourceKey)) {
          await tx.contractEvent.create({ data: desired });
        }
      }
      await this.balance.refreshCeiling(contract.id, tx);
      return contract.id;
    });
  }

  private async ingestLpu(ids: Map<string, string>, report: IngestionReport): Promise<void> {
    for (const row of await this.source.lpu()) {
      const contractId = ids.get(row.cd_contrato);
      if (!contractId) {
        report.errors.push({ table: 'tb_itens_lpu_origem', key: String(row.id_seq), reason: CONTRACT_NOT_INGESTED });
        continue;
      }
      const data = {
        contractId,
        item: row.cd_item_servico,
        unitPrice: row.vl_unitario,
        validFrom: row.dt_inicio_vigencia,
        validTo: row.dt_fim_vigencia,
        amendmentNumber: row.nr_aditivo_origem,
      };
      await this.prisma.lpuPrice.upsert({ where: { sourceSeqId: row.id_seq }, update: data, create: { sourceSeqId: row.id_seq, ...data } });
      report.lpu += 1;
    }
  }

  private async ingestMeasurements(ids: Map<string, string>, report: IngestionReport): Promise<void> {
    for (const row of await this.source.measurements()) {
      const contractId = ids.get(row.cd_contrato);
      if (!contractId) {
        report.errors.push({ table: 'tb_medicoes_campo', key: row.id_boletim, reason: CONTRACT_NOT_INGESTED });
        continue;
      }
      const data = {
        contractId,
        item: row.cd_item_servico,
        executionDate: row.dt_execucao_servico,
        approvalDate: row.dt_aprovacao_campo,
        quantity: row.qtd_medida,
        slaPct: row.pct_sla_atingido,
      };
      await this.prisma.measurement.upsert({ where: { bulletinId: row.id_boletim }, update: data, create: { bulletinId: row.id_boletim, ...data } });
      report.measurements += 1;
    }
  }

  private async ingestInvoices(ids: Map<string, string>, report: IngestionReport): Promise<void> {
    const seen = new Map<string, number>();
    for (const row of await this.source.invoices()) {
      if (!ids.has(row.cd_contrato)) {
        report.errors.push({ table: 'tb_faturas_sap', key: row.nr_doc_miro, reason: CONTRACT_NOT_INGESTED });
        continue;
      }
      const tuple = JSON.stringify(row);
      const ordinal = seen.get(tuple) ?? 0;
      seen.set(tuple, ordinal + 1);
      const r = await this.ingestMovement(row, ordinal);
      if (r === 'NEW') report.newMovements += 1;
      else report.ignoredMovements += 1;
    }
  }

  private async ingestDocuments(ids: Map<string, string>, report: IngestionReport): Promise<void> {
    const docs: { attachmentId: string; contractCode: string; documentType: string; fileName: string; content: string }[] = [];
    for (const a of await this.source.attachments()) {
      docs.push({
        attachmentId: String(a.id_anexo),
        contractCode: a.cd_contrato,
        documentType: a.tp_documento,
        fileName: a.nm_arquivo,
        content: a.conteudo_extraido_txt,
      });
    }
    for (const c of await this.source.contracts()) {
      if (c.ds_obs_juridica?.trim()) {
        docs.push({
          attachmentId: `NOTES:${c.cd_contrato}`,
          contractCode: c.cd_contrato,
          documentType: 'LEGAL_NOTES',
          fileName: 'tb_contratos_mestre.ds_obs_juridica',
          content: c.ds_obs_juridica,
        });
      }
    }
    for (const d of docs) {
      const contractId = ids.get(d.contractCode);
      if (!contractId) {
        report.errors.push({ table: 'tb_anexos_ged', key: d.attachmentId, reason: CONTRACT_NOT_INGESTED });
        continue;
      }
      await this.upsertDocument({ attachmentId: d.attachmentId, contractId, documentType: d.documentType, fileName: d.fileName, content: d.content });
      report.documents += 1;
    }
  }

  async upsertDocument(d: { attachmentId: string; contractId: string; documentType: string; fileName: string; content: string }): Promise<void> {
    const { attachmentId, ...rest } = d;
    const data = { ...rest, sha256: sha256(d.content) };
    await this.prisma.$transaction(async (tx) => {
      const doc = await tx.gedDocument.upsert({ where: { attachmentId }, update: data, create: { attachmentId, ...data } });
      const stale = await tx.aiExtraction.findMany({
        where: { documentId: doc.id, status: 'PENDING_REVIEW', sha256: { not: data.sha256 } },
        select: { id: true },
      });
      if (!stale.length) return;
      const ids = stale.map((o) => o.id);
      await tx.aiExtraction.updateMany({
        where: { id: { in: ids } },
        data: { status: 'STALE', error: 'Documento alterado na origem antes da revisão' },
      });
      await tx.contractEvent.updateMany({ where: { extractionId: { in: ids }, status: 'PENDING' }, data: { status: 'SUPERSEDED' } });
      logger.info({ attachmentId, extractions: ids.length }, 'pending extractions marked as stale');
    });
  }
}
