import { Injectable } from '@nestjs/common';
import { SourceDb } from '../prisma/source-db';

export interface SourceContractRow {
  cd_contrato: string;
  cd_categoria: string;
  cd_regional: string;
  dt_inicio_orig: string;
  dt_fim_orig: string;
  dt_prorrogacao_fim: string | null;
  vl_teto_inicial: string;
  vl_aditivo_1: string | null;
  vl_aditivo_2: string | null;
  vl_saldo_calculado: string | null;
  ds_obs_juridica: string | null;
}

export interface SourceLpuRow {
  id_seq: number;
  cd_contrato: string;
  cd_item_servico: string;
  vl_unitario: string;
  dt_inicio_vigencia: string;
  dt_fim_vigencia: string | null;
  nr_aditivo_origem: number | null;
}

export interface SourceMeasurementRow {
  id_boletim: string;
  cd_contrato: string;
  cd_item_servico: string;
  dt_execucao_servico: string;
  dt_aprovacao_campo: string;
  qtd_medida: string;
  pct_sla_atingido: string;
}

export interface SourceInvoiceRow {
  nr_doc_miro: string;
  cd_contrato: string;
  id_boletim_ref: string | null;
  tp_movimento: 'FATURA' | 'ESTORNO';
  dt_emissao_nf: string;
  qtd_faturada: string;
  vl_unitario_cobrado: string;
  vl_total_movimento: string;
}

export interface SourceAttachmentRow {
  id_anexo: number;
  cd_contrato: string;
  tp_documento: string;
  nm_arquivo: string;
  dt_upload: string;
  conteudo_extraido_txt: string;
}

@Injectable()
export class SourceRepository {
  constructor(private readonly db: SourceDb) {}

  contracts() {
    return this.db.query<SourceContractRow>('SELECT * FROM source.tb_contratos_mestre ORDER BY cd_contrato');
  }
  lpu() {
    return this.db.query<SourceLpuRow>('SELECT * FROM source.tb_itens_lpu_origem ORDER BY id_seq');
  }
  measurements() {
    return this.db.query<SourceMeasurementRow>('SELECT * FROM source.tb_medicoes_campo ORDER BY id_boletim');
  }
  invoices() {
    return this.db.query<SourceInvoiceRow>(
      `SELECT * FROM source.tb_faturas_sap
       ORDER BY nr_doc_miro, dt_emissao_nf, tp_movimento, id_boletim_ref NULLS FIRST, vl_total_movimento`,
    );
  }
  attachments() {
    return this.db.query<SourceAttachmentRow>('SELECT * FROM source.tb_anexos_ged ORDER BY id_anexo');
  }
}
