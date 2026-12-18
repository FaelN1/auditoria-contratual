DO $seed$
BEGIN
  IF EXISTS (SELECT 1 FROM source.tb_contratos_mestre) THEN
    RETURN;
  END IF;

  INSERT INTO source.tb_contratos_mestre VALUES
    ('CT-001','MANUTENCAO','SUDESTE','01/01/2026','30/06/2026','31/12/2026',500000.00,NULL,NULL,500000.00,
     'Prorrogado até 31/12/2026 sem acréscimo de verba, conforme 2º Termo Aditivo.'),
    ('CT-002','LIMPEZA','SUDESTE','01/02/2026','31/01/2027',NULL,300000.00,NULL,NULL,300000.00,
     'Contrato suspenso de 01/03/2026 a 31/03/2026 conforme Termo de Suspensão nº 02.'),
    ('CT-003','MANUTENCAO','SUL','01/01/2026','31/12/2026',NULL,200000.00,NULL,NULL,200000.00,
     'Encerramento antecipado com data de corte em 30/09/2026. Serviços executados até a data de corte podem ser faturados.'),
    ('CT-004','LIMPEZA','SUL','01/03/2026','28/02/2027',NULL,10000.00,2000.00,NULL,10000.00,NULL),
    ('CT-005','MANUTENCAO','SUL','31/02/2026','31/12/2026',NULL,50000.00,NULL,NULL,50000.00,NULL);

  INSERT INTO source.tb_itens_lpu_origem VALUES
    (1,'CT-001','ITM-MAN-01',100.00,'2026-01-01',NULL,0),
    (2,'CT-001','ITM-MAN-01',110.00,'2026-06-01',NULL,1), -- price adjustment; the previous record kept a NULL end
    (3,'CT-001','ITM-MAN-02',250.00,'2026-01-01',NULL,0),
    (4,'CT-002','ITM-LIM-01',12.50,'2026-02-01',NULL,0),
    (5,'CT-003','ITM-MAN-01',95.00,'2026-01-01',NULL,0),
    (6,'CT-004','ITM-LIM-02',50.00,'2026-03-01',NULL,0);

  INSERT INTO source.tb_medicoes_campo VALUES
    ('BM-1001','CT-001','ITM-MAN-01','2026-05-20','2026-06-10',10,99.00),
    ('BM-1002','CT-001','ITM-MAN-02','2026-04-15','2026-04-20',8,95.00),
    ('BM-1003','CT-001','ITM-MAN-01','2026-08-10','2026-08-15',20,99.00),
    ('BM-2001','CT-002','ITM-LIM-01','2026-03-15','2026-03-20',1000,97.00),
    ('BM-2002','CT-002','ITM-LIM-01','2026-04-10','2026-04-15',1000,96.00),
    ('BM-2003','CT-002','ITM-LIM-01','2026-05-12','2026-05-15',800,99.00),
    ('BM-3001','CT-003','ITM-MAN-01','2026-09-20','2026-09-28',30,99.00),
    ('BM-3002','CT-003','ITM-MAN-01','2026-10-05','2026-10-08',10,99.00),
    ('BM-4001','CT-004','ITM-LIM-02','2026-04-10','2026-04-12',120,99.00),
    ('BM-4002','CT-004','ITM-LIM-02','2026-05-10','2026-05-12',130,99.00);

  INSERT INTO source.tb_faturas_sap VALUES
    ('MIRO-5001','CT-001','BM-1001','FATURA','2026-06-20',10,110.00,1100.00),
    ('MIRO-5002','CT-001','BM-1002','FATURA','2026-05-05',8,250.00,2000.00),
    ('MIRO-5003','CT-001','BM-1003','FATURA','2026-08-25',20,110.00,2200.00),
    ('MIRO-6001','CT-002','BM-2001','FATURA','2026-03-25',1000,12.50,12500.00),
    ('MIRO-6002','CT-002','BM-2002','FATURA','2026-04-20',1000,12.50,12500.00),
    ('MIRO-6002','CT-002','BM-2002','ESTORNO','2026-04-25',1000,12.50,12500.00),
    ('MIRO-6003','CT-002','BM-2002','FATURA','2026-04-28',1000,12.50,12500.00),
    ('MIRO-6004','CT-002','BM-2003','FATURA','2026-05-20',800,12.50,10000.00),
    ('MIRO-6005','CT-002','BM-2003','FATURA','2026-05-22',800,12.50,10000.00),
    ('MIRO-7001','CT-003','BM-3001','FATURA','2026-10-15',30,95.00,2850.00),
    ('MIRO-7002','CT-003','BM-3002','FATURA','2026-10-20',10,95.00,950.00),
    ('MIRO-7003','CT-003',NULL,'FATURA','2026-11-05',5,95.00,475.00),
    ('MIRO-8001','CT-004','BM-4001','FATURA','2026-04-20',120,50.00,6000.00),
    ('MIRO-8002','CT-004','BM-4002','FATURA','2026-05-20',140,50.00,7000.00);

  INSERT INTO source.tb_anexos_ged VALUES
    (1,'CT-001','CONTRATO','CT-001_contrato.pdf','2026-01-02 09:00',
     'CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE MANUTENÇÃO Nº CT-001. CLÁUSULA 3ª - VIGÊNCIA: o presente contrato vigora de 01/01/2026 a 30/06/2026. CLÁUSULA 5ª - PREÇO: os serviços serão remunerados conforme a Lista de Preços Unitários (LPU) anexa. CLÁUSULA 7ª - NÍVEL DE SERVIÇO: a meta de SLA é de 98%, com aplicação de deflator sobre a medição quando não atingida.'),
    (2,'CT-001','ADITIVO','CT-001_aditivo_01.pdf','2026-05-28 14:30',
     '1º TERMO ADITIVO AO CONTRATO CT-001. CLÁUSULA 1ª - REAJUSTE: o preço unitário do item ITM-MAN-01 passa a R$ 110,00 a partir de 01/06/2026, mantidas as demais condições.'),
    (3,'CT-001','ADITIVO','CT-001_aditivo_02.pdf','2026-06-20 10:00',
     '2º TERMO ADITIVO AO CONTRATO CT-001. CLÁUSULA 1ª - PRAZO: fica o contrato prorrogado até 31/12/2026, sem acréscimo de verba ao valor global.'),
    (4,'CT-002','TERMO_SUSPENSAO','CT-002_termo_suspensao_02.pdf','2026-02-27 16:00',
     'TERMO DE SUSPENSÃO Nº 02 DO CONTRATO CT-002. CLÁUSULA ÚNICA: por interesse da administração, fica o contrato suspenso de 01/03/2026 a 31/03/2026, período no qual não deverão ser executados serviços.'),
    (5,'CT-003','TERMO_ENCERRAMENTO','CT-003_termo_encerramento.pdf','2026-09-25 11:00',
     'TERMO DE ENCERRAMENTO ANTECIPADO DO CONTRATO CT-003. CLÁUSULA 1ª - fica estabelecida a data de corte em 30/09/2026. CLÁUSULA 2ª - os serviços executados até a data de corte poderão ser faturados após o encerramento.'),
    (6,'CT-004','CONTRATO','CT-004_contrato.pdf','2026-03-01 08:00',
     'CONTRATO DE LIMPEZA DE ÁREAS EXTERNAS Nº CT-004. Valor global de R$ 10.000,00. CLÁUSULA 4ª - meta de SLA de 95%.');
END
$seed$;
