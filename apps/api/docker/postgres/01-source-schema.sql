CREATE SCHEMA IF NOT EXISTS source;

CREATE TABLE IF NOT EXISTS source.tb_contratos_mestre (
  cd_contrato         varchar(20) PRIMARY KEY,
  cd_categoria        varchar(30) NOT NULL,
  cd_regional         varchar(30) NOT NULL,
  dt_inicio_orig      varchar(10) NOT NULL,  -- 'DD/MM/YYYY'
  dt_fim_orig         varchar(10) NOT NULL,  -- 'DD/MM/YYYY'
  dt_prorrogacao_fim  varchar(10),           -- overwritten on every extension
  vl_teto_inicial     numeric(15,2) NOT NULL,
  vl_aditivo_1        numeric(15,2),
  vl_aditivo_2        numeric(15,2),
  vl_saldo_calculado  numeric(15,2),         -- initial consolidated balance only
  ds_obs_juridica     text
);

CREATE TABLE IF NOT EXISTS source.tb_itens_lpu_origem (
  id_seq              integer PRIMARY KEY,
  cd_contrato         varchar(20) NOT NULL,  -- no formal FK
  cd_item_servico     varchar(20) NOT NULL,
  vl_unitario         numeric(15,4) NOT NULL,
  dt_inicio_vigencia  date NOT NULL,
  dt_fim_vigencia     date,                  -- may stay NULL after a new amendment
  nr_aditivo_origem   integer
);

CREATE TABLE IF NOT EXISTS source.tb_medicoes_campo (
  id_boletim          varchar(20) PRIMARY KEY,
  cd_contrato         varchar(20) NOT NULL,
  cd_item_servico     varchar(20) NOT NULL,
  dt_execucao_servico date NOT NULL,         -- service period
  dt_aprovacao_campo  date NOT NULL,
  qtd_medida          numeric(15,3) NOT NULL,
  pct_sla_atingido    numeric(5,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS source.tb_faturas_sap (
  nr_doc_miro          varchar(20) NOT NULL, -- several rows per document
  cd_contrato          varchar(20) NOT NULL,
  id_boletim_ref       varchar(20),          -- NULL when billing precedes the bulletin
  tp_movimento         varchar(10) NOT NULL CHECK (tp_movimento IN ('FATURA','ESTORNO')),
  dt_emissao_nf        date NOT NULL,
  qtd_faturada         numeric(15,3) NOT NULL,
  vl_unitario_cobrado  numeric(15,4) NOT NULL,
  vl_total_movimento   numeric(15,2) NOT NULL -- ESTORNO (reversal) is positive too
);

CREATE TABLE IF NOT EXISTS source.tb_anexos_ged (
  id_anexo              integer PRIMARY KEY,
  cd_contrato           varchar(20) NOT NULL,
  tp_documento          varchar(40) NOT NULL,
  nm_arquivo            varchar(200) NOT NULL,
  dt_upload             timestamp NOT NULL,
  conteudo_extraido_txt text NOT NULL
);
