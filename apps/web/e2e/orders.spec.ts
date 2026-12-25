import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';

/**
 * Commande de médicaments côté patient, avec l'API réelle et la pharmacie de démonstration (`pnpm --filter @salissa/api seed`) :
 *   E2E_BASE_URL=http://localhost:5173 pnpm --filter @salissa/web test:e2e orders --workers=1
 * Chaque test crée ses propres comptes : aucun compte de démonstration n'est utilisé.
 */
test.skip(!process.env['E2E_BASE_URL'], 'Nécessite la pile (E2E_BASE_URL).');

const PASSWORD = 'Un-bon-mot-de-passe-9';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const randomIp = () => `10.${[1, 2, 3].map(() => Math.floor(Math.random() * 250) + 1).join('.')}`;
const randomPhone = () => {
  const digits = String(Math.floor(Math.random() * 10_000_000)).padStart(7, '0');
  return `06 ${digits.slice(0, 3)} ${digits.slice(3, 5)} ${digits.slice(5)}`;
};

async function csrf(request: APIRequestContext): Promise<string> {
  await request.get('/api/v1/auth/csrf');
  const state = await request.storageState();
  return state.cookies.find((cookie) => cookie.name === 'salissa_csrf')?.value ?? '';
}

async function call<T>(
  request: APIRequestContext,
  method: 'post' | 'get' | 'delete',
  path: string,
  data?: unknown,
): Promise<T> {
  const response =
    method === 'get'
      ? await request.get(path)
      : await request[method](path, { data, headers: { 'X-CSRF-Token': await csrf(request) } });
  expect(response.ok(), `${method} ${path} → ${response.status()}`).toBe(true);
  return (response.status() === 204 ? undefined : await response.json()) as T;
}

interface Account {
  page: Page;
  phone: string;
}

/** Nouveau contexte de navigateur, avec son compte créé par le vrai parcours d'inscription. */
async function newAccount(
  browser: Browser,
  role: 'PATIENT' | 'CAREGIVER',
  firstName: string,
): Promise<Account> {
  const context = await browser.newContext({
    baseURL: process.env['E2E_BASE_URL'],
    locale: 'fr-FR',
    timezoneId: 'Africa/Brazzaville',
    extraHTTPHeaders: { 'X-Forwarded-For': randomIp() },
  });
  const page = await context.newPage();
  const phone = randomPhone();
  await call(page.request, 'post', '/api/v1/auth/phone/request-code', { phone });
  const sms = await call<{ body: string | null }>(
    page.request,
    'get',
    `/api/v1/dev/last-sms?phone=${encodeURIComponent(phone)}`,
  );
  const code = sms.body?.match(/\b(\d{6})\b/)?.[1] ?? '';
  const verified = await call<{ verificationToken: string }>(
    page.request,
    'post',
    '/api/v1/auth/phone/verify',
    {
      phone,
      code,
    },
  );
  await call(page.request, 'post', '/api/v1/auth/register', {
    verificationToken: verified.verificationToken,
    firstName,
    roles: [role],
    credential: { type: 'PASSWORD', value: PASSWORD },
    consents: { healthData: true, notifications: true, caregiverSharing: false },
  });
  return { page, phone };
}

async function expectNoViolations(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(
    results.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.slice(0, 2).map((n) => n.target.join(' ')),
    })),
    label,
  ).toEqual([]);
}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test('commande : choisir une pharmacie, joindre l’ordonnance, envoyer, annuler', async ({
  browser,
}) => {
  const patient = await newAccount(browser, 'PATIENT', 'Awa');
  try {
    const page = patient.page;

    await page.goto('/commandes');
    await expect(page.getByRole('heading', { name: 'Mes commandes' })).toBeVisible();
    await expect(page.getByText('Aucune commande')).toBeVisible();
    await expectNoViolations(page, 'mes commandes (vide)');

    await page.getByRole('link', { name: 'Nouvelle commande' }).click();
    await expect(page.getByTestId('pharmacy-card').first()).toBeVisible();
    await expectNoViolations(page, 'choix de la pharmacie');
    await page
      .getByTestId('pharmacy-card')
      .filter({ hasText: 'Pharmacie du Marché (démo)' })
      .getByRole('button', { name: /Choisir cette pharmacie/ })
      .click();

    // Brouillon : sans photo, l'envoi est refusé avec une explication claire.
    await expect(page.getByTestId('status')).toHaveText('Brouillon');
    await page.getByTestId('submit').click();
    await expect(page.getByText('Joignez au moins une photo de votre ordonnance.')).toBeVisible();

    await page.getByTestId('photo-input').setInputFiles({
      name: 'ordonnance.png',
      mimeType: 'image/png',
      buffer: PNG,
    });
    await expect(page.getByTestId('images').getByText('Photo 1', { exact: true })).toBeVisible();
    await expectNoViolations(page, 'brouillon de commande');

    await page.getByTestId('submit').click();
    await expect(page.getByTestId('status')).toHaveText('Envoyée à la pharmacie');
    await expect(page.getByTestId('timeline')).toContainText('Brouillon');
    await expectNoViolations(page, 'commande envoyée');

    await page.getByRole('button', { name: 'Annuler la commande' }).click();
    await page.getByRole('button', { name: 'Oui, annuler' }).click();
    await expect(page.getByTestId('status')).toHaveText('Annulée');

    await page.goto('/commandes');
    await expect(page.getByTestId('order-card')).toHaveCount(1);
  } finally {
    await patient.page.context().close();
  }
});
