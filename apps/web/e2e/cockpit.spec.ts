import { expect, Page, test } from '@playwright/test';

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('senha123');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/exceptions/);
}

test.describe.configure({ mode: 'serial' });

test('auditor only sees exceptions from her own region', async ({ page }) => {
  await signIn(page, 'ana@sudeste.local');
  const rows = page.getByTestId('exception-row');
  await expect(rows.first()).toBeVisible();
  const texts = await rows.allInnerTexts();
  expect(texts.every((t) => /CT-001|CT-002/.test(t))).toBe(true);
  expect(texts.some((t) => /CT-003|CT-004/.test(t))).toBe(false);
});

test('financial data shows up before the AI draft, which arrives by streaming', async ({ page }) => {
  await signIn(page, 'ana@sudeste.local');
  await page.getByRole('link', { name: 'Preço diferente da LPU' }).click();
  await expect(page.getByTestId('calc-memory')).toBeVisible();
  await expect(page.getByTestId('impact')).toHaveText(/R\$\s*100,00/);
  await expect(page.getByTestId('draft')).toHaveAttribute('data-state', 'waiting');
  await expect(page.getByTestId('draft')).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
  await expect(page.getByTestId('draft')).toContainText('Contrato CT-001');
  await expect(page.getByTestId('service-period-state')).toContainText('20/05/2026');
  await expect(page.getByTestId('service-period-state')).toContainText('v1');
});

test('rejection requires a structured reason and is recorded', async ({ page }) => {
  await signIn(page, 'ana@sudeste.local');
  await page.getByRole('link', { name: 'Preço diferente da LPU' }).click();
  await page.getByRole('button', { name: 'Rejeitar exceção' }).click();
  await page.getByLabel('A regra apontou algo que está correto').check();
  await page.getByLabel(/Comentário/).fill('Preço renegociado, ver ata de 15/05');
  await page.getByRole('button', { name: 'Enviar rejeição' }).click();
  await expect(page.getByTestId('recorded-decision')).toContainText('Exceção rejeitada');
  await expect(page.getByTestId('recorded-decision')).toContainText('A regra apontou algo que está correto');
});

test('auditor cannot approve events; manager approves the suspension and the exception shows up', async ({ page }) => {
  await signIn(page, 'ana@sudeste.local');
  await page.goto('/extractions');
  await expect(page.getByText('Só gestores aprovam eventos que alteram o contrato.').first()).toBeVisible();
  await page.getByRole('button', { name: 'Sair' }).click();

  await signIn(page, 'gestor@corp.local');
  await page.goto('/extractions');
  const card = page.getByTestId('extraction').filter({ hasText: 'CT-002_termo_suspensao_02.pdf' });
  await expect(card).toContainText('Suspensão de 01/03/2026 a 31/03/2026');
  await card.getByRole('button', { name: /Aprovar/ }).click();
  await expect(page.getByTestId('extraction').filter({ hasText: 'CT-002_termo_suspensao_02.pdf' })).toHaveCount(0);

  await page.goto('/exceptions');
  await expect(page.getByRole('link', { name: 'Serviço durante suspensão' })).toBeVisible();
});

test('contract from another region is not shown', async ({ page }) => {
  await signIn(page, 'ana@sudeste.local');
  await page.goto('/contracts/CT-003');
  await expect(page.getByRole('heading', { name: 'Contrato não encontrado' })).toBeVisible();
});

test('link carrying an exception from another contract does not show that exception', async ({ page }) => {
  await signIn(page, 'ana@sudeste.local');
  await page.getByRole('link', { name: 'Desconto de SLA não aplicado' }).click();
  await expect(page.getByTestId('calc-memory')).toBeVisible();
  const ct001ExceptionId = new URL(page.url()).searchParams.get('exception');
  expect(ct001ExceptionId).toBeTruthy();

  await page.goto(`/contracts/CT-002?exception=${ct001ExceptionId}`);
  await expect(page.getByRole('heading', { name: 'Contrato CT-002' })).toBeVisible();
  await expect(page.locator('#exception-title')).not.toHaveText('Desconto de SLA não aplicado');
  await expect(page.locator('#exception-title')).toHaveText(/Boletim faturado em duplicidade|Serviço durante suspensão/);
});

test('extraction review filters discarded and no-news extractions, with totals computed on the server', async ({ page }) => {
  await signIn(page, 'gestor@corp.local');
  await page.goto('/extractions');
  await expect(page.getByTestId('ai-totals')).toContainText('9 documentos processados');
  await page.getByRole('link', { name: 'Sem eventos novos' }).click();
  await expect(page).toHaveURL(/status=NO_NEW_EVENTS/);
  await expect(page.getByTestId('extraction').first()).toBeVisible();
  await page.getByRole('link', { name: 'Descartadas pela checagem' }).click();
  await expect(page).toHaveURL(/status=DISCARDED_GROUNDING/);
  await expect(page.getByText('Nenhuma extração nesta situação.')).toBeVisible();
});
