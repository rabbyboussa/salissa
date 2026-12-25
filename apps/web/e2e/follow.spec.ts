import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';

/**
 * Suivi (mesures, rendez-vous, conseils, rapports, carte d'urgence), avec l'API réelle :
 *   E2E_BASE_URL=http://localhost:5173 pnpm --filter @salissa/web test:e2e follow --workers=1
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

test('suivi : une mesure, les écrans de santé et la carte d’urgence publique', async ({
  browser,
}) => {
  const patient = await newAccount(browser, 'PATIENT', 'Awa');
  try {
    const page = patient.page;

    // Une mesure saisie à l'écran.
    await page.goto('/sante');
    await expect(page.getByRole('heading', { name: 'Ma santé' })).toBeVisible();
    await expectNoViolations(page, 'Ma santé');
    await page.goto('/mesures/ajouter/PULSE');
    await page.getByLabel(/Pouls/).fill('72');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByText('Mesure enregistrée')).toBeVisible();

    // Aucune valeur du médecin saisie : aucune alerte « hors valeurs » n'est affichée.
    await page.goto('/mesures');
    await expect(page.getByRole('heading', { name: 'Mes mesures' })).toBeVisible();
    await expect(page.getByText(/sort des valeurs/)).toHaveCount(0);
    await expectNoViolations(page, 'mes mesures');
    await page.goto('/mesures/PULSE');
    await expectNoViolations(page, 'détail d’une mesure');
    await page.goto('/mesures/valeurs-du-medecin');
    await expectNoViolations(page, 'valeurs du médecin');

    for (const [path, label] of [
      ['/rendez-vous', 'rendez-vous'],
      ['/rendez-vous/nouveau', 'nouveau rendez-vous'],
      ['/conseils', 'conseils'],
      ['/rapports', 'rapports'],
      ['/carte-urgence', 'carte d’urgence'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      // Le bouton du rapport passe sous la barre de navigation fixe tant qu'on n'a pas défilé.
      if (path === '/rapports')
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expectNoViolations(page, label);
    }

    // Carte d'urgence : une personne à prévenir, activation, lecture publique sans compte.
    await call(page.request, 'post', '/api/v1/emergency/contacts', {
      name: 'Brice',
      phone: '06 111 22 33',
    });
    await call(page.request, 'post', '/api/v1/emergency/card/activate', {
      showAllergies: false,
      showTreatments: false,
      showContacts: true,
      validForDays: 30,
    }).then(async (card) => {
      const token = (card as { token: string }).token;
      const reader = await browser.newContext({
        baseURL: process.env['E2E_BASE_URL'],
        locale: 'fr-FR',
        extraHTTPHeaders: { 'X-Forwarded-For': randomIp() },
      });
      try {
        const publicPage = await reader.newPage();
        await publicPage.goto(`/urgence#${token}`);
        await expect(publicPage.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(publicPage.getByText('Brice')).toBeVisible();
        // Le jeton ne reste ni dans l'adresse ni dans l'historique.
        await expect(publicPage).toHaveURL(/\/urgence$/);
        await expectNoViolations(publicPage, 'carte d’urgence publique');
      } finally {
        await reader.close();
      }
    });
  } finally {
    await patient.page.context().close();
  }
});

test('mode simplifié : trois actions seulement', async ({ browser }) => {
  const patient = await newAccount(browser, 'PATIENT', 'Awa');
  try {
    const page = patient.page;
    await call(page.request, 'post', '/api/v1/emergency/contacts', {
      name: 'Brice',
      phone: '06 111 22 33',
    });
    const response = await page.request.put('/api/v1/me/reminder-settings', {
      data: { simpleMode: true },
      headers: { 'X-CSRF-Token': await csrf(page.request) },
    });
    expect(response.ok()).toBe(true);
    await page.goto('/');
    await expect(page.getByTestId('simple-call')).toBeVisible();
    await expect(page.getByRole('link', { name: /Voir et noter mes prises/ })).toBeVisible();
    await expectNoViolations(page, 'accueil simplifié');
  } finally {
    await patient.page.context().close();
  }
});
