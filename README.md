# Auditoria Contratual: Regras de Negócio e IA Generativa

Plataforma que confere medições de campo e faturas do SAP contra a **versão do contrato vigente na data em que o serviço foi executado**. Contratos mudam ao longo do tempo (reajustes, prorrogações, suspensões, encerramentos e estornos), e cada caso é tratado por um motor determinístico. A IA (Gemini) só **propõe** eventos jurídicos lidos dos documentos, redige minutas e responde perguntas. Nenhum valor financeiro passa por ela, e nada muda no contrato sem aprovação humana.

Entrega da **Trilha B (Full Stack)**, com o núcleo da **Trilha A** (motor isolado e testes de borda).

## Como rodar

Pré-requisitos: Node 22+, pnpm 11+ e Docker.

```bash
cp .env.example .env
pnpm install
pnpm setup:local  # sobe Postgres e Redis, cria o schema, semeia usuários, ingere a origem, audita e roda a extração de IA (mock)
pnpm dev        # API em http://localhost:3001 e cockpit em http://localhost:3000
```

Usuários de demonstração (senha `senha123`):

| E-mail | Papel | Regionais |
|---|---|---|
| `ana@sudeste.local` | Auditora | Sudeste (CT-001, CT-002) |
| `bruno@sul.local` | Auditor | Sul (CT-003, CT-004) |
| `gestor@corp.local` | Gestora (aprova eventos de IA) | Sudeste e Sul |
| `admin@corp.local` | Administrador | Sudeste e Sul |

### Usar o Gemini de verdade

No `.env`, troque `AI_PROVIDER=mock` por `AI_PROVIDER=gemini` e preencha `GEMINI_API_KEY`. Para usar o Vertex AI, preencha `VERTEX_PROJECT` (e `VERTEX_LOCATION`) com credenciais ADC. O mock é o padrão: é determinístico, não tem custo e simula de 5 a 6 segundos de latência (`AI_MOCK_LATENCY_MS`). `AI_MOCK_FAIL_RATE` injeta falhas para demonstrar retentativa, circuit breaker e DLQ.

## Testes

```bash
pnpm test        # motor (Jest, 59 casos) + unidades da API (breaker, grounding, extração)
pnpm test:api    # integração da API com Postgres/Redis reais (schema isolado audit_test)
pnpm test:ui     # Playwright do cockpit (schema isolado audit_e2e, portas 3100/3101)
pnpm test:all
```

As suítes de integração nunca tocam os dados de desenvolvimento.

## Cenários da massa de dados

As tabelas de origem (`apps/api/docker/postgres/`) reproduzem a especificação do desafio, inclusive as datas em texto `DD/MM/YYYY`, e são lidas por um role **somente leitura**.

| Contrato | Regional | O que demonstra |
|---|---|---|
| CT-001 | Sudeste | Serviço executado antes do reajuste (LPU com `dt_fim_vigencia` NULL) e cobrado com o preço novo; SLA abaixo da meta sem desconto; prorrogação sem verba (serviço de agosto válido) |
| CT-002 | Sudeste | Suspensão só em texto livre (vira evento após a IA extrair e a gestora aprovar); estorno seguido de refaturamento (não é duplicidade); boletim faturado duas vezes |
| CT-003 | Sul | Encerramento antecipado: fatura após o corte de serviço anterior a ele é válida (residual); serviço após o corte; fatura sem boletim |
| CT-004 | Sul | Teto + aditivo em coluna fixa excedido; quantidade faturada acima da medida; `vl_saldo_calculado` desatualizado ignorado |
| CT-005 | Sul | Data impossível (`31/02/2026`): reportada pela ingestão sem derrubar o restante |

## Fluxo para avaliar em 3 minutos

1. Entre como **ana**: a lista mostra só exceções do Sudeste.
2. Abra **Preço diferente da LPU** (CT-001). A linha do tempo marca a data do serviço (20/05/2026) na versão v1. A memória de cálculo aparece na hora, e a minuta da IA chega em streaming depois.
3. Rejeite com um motivo estruturado ou confirme. A decisão vai para a trilha de auditoria.
4. Em **Eventos extraídos por IA**, a ana vê os eventos mas não pode aprovar.
5. Entre como **gestor@corp.local**, aprove a suspensão do CT-002 e volte às exceções: aparece **Serviço durante suspensão**.
6. Em qualquer contrato, use **Pergunte sobre este contrato**. A resposta cita as fontes.

## Estrutura

```
packages/domain   motor determinístico em TypeScript puro (datas, dinheiro, vigência, LPU, regras por categoria, verificações)
apps/api          NestJS: ingestão, auditoria, RBAC/ABAC (CASL), IA (mock/Gemini), BullMQ + DLQ, SSE
apps/web          Next.js (App Router): BFF com cookie httpOnly, cockpit, revisão de extrações
```

## Endpoints principais

| Método | Rota | Descrição |
|---|---|---|
| POST | `/auth/login` | JWT (8h) |
| GET | `/contracts` | Contratos da(s) regional(is) do usuário, com saldo |
| GET | `/contracts/:id/timeline?servicePeriod=YYYY-MM-DD` | Eventos, versões e estado do contrato na data |
| POST | `/contracts/:id/ask` | Perguntas e respostas em SSE, com citações verificadas |
| GET | `/exceptions?status=&type=&contract=` | Exceções |
| GET | `/exceptions/:id` | Memória de cálculo e cláusulas literais |
| GET | `/exceptions/:id/draft` | Minuta de notificação em SSE |
| POST | `/exceptions/:id/decision` | Confirmar ou rejeitar (motivo estruturado, controle otimista) |
| GET/POST | `/extractions`, `/extractions/summary`, `/extractions/run`, `/extractions/:id/decision` | Pipeline de IA, totais de uso/custo e aprovação humana |
| POST | `/ingestion/run` | Reingestão e reauditoria (gestor/admin) |

Recurso de outra regional sempre responde **404**, inclusive nos endpoints de streaming.
