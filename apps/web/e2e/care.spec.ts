import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';

/**
 * Proches et demande d'aide, avec l'API réelle (SMS simulé) :
 *   E2E_BASE_URL=http://localhost:5173 pnpm --filter @salissa/web test:e2e care --workers=1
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

async function linkByQr(patient: Account, caregiver: Account): Promise<string> {
  const qr = await call<{ token: string }>(
    patient.page.request,
    'post',
    '/api/v1/care/invitations/qr',
    {
      permissions: ['VIEW_INTAKES', 'RECEIVE_ALERTS'],
    },
  );
  await call(caregiver.page.request, 'post', '/api/v1/care/invitations/redeem', {
    token: qr.token,
  });
  const me = await call<{ user: { id: string } }>(patient.page.request, 'get', '/api/v1/me');
  return me.user.id;
}

test('scénario 3 : le proche révoqué perd l’accès tout de suite, à l’écran aussi', async ({
  browser,
}) => {
  const patient = await newAccount(browser, 'PATIENT', 'Awa');
  const caregiver = await newAccount(browser, 'CAREGIVER', 'Brice');
  try {
    const patientId = await linkByQr(patient, caregiver);

    await caregiver.page.goto('/');
    await expect(caregiver.page.getByTestId('patient-card')).toContainText('Awa');
    await caregiver.page.getByTestId('patient-card').click();
    await expect(caregiver.page.getByTestId('headline')).toBeVisible();
    await expectNoViolations(caregiver.page, 'suivi du proche');

    // Le patient retire ce proche depuis son écran « Mes proches ».
    await patient.page.goto('/proches');
    await expect(patient.page.getByTestId('caregiver-card')).toContainText('Brice');
    await expectNoViolations(patient.page, 'mes proches');
    await patient.page.getByRole('button', { name: 'Retirer ce proche' }).click();
    await patient.page.getByRole('button', { name: 'Oui, confirmer' }).click();
    await expect(patient.page.getByTestId('caregiver-card')).toHaveCount(0);

    // Sans rien recharger côté serveur : la page suivante du proche est refusée.
    await caregiver.page.goto(`/suivi/${patientId}`);
    await expect(caregiver.page.getByRole('alert')).toContainText('introuvable');
    await caregiver.page.goto('/');
    await expect(caregiver.page.getByTestId('patient-card')).toHaveCount(0);
  } finally {
    await patient.page.context().close();
    await caregiver.page.context().close();
  }
});

test('scénario 8 : la demande d’aide est suivie par le patient et prise en charge par un proche', async ({
  browser,
}) => {
  const patient = await newAccount(browser, 'PATIENT', 'Awa');
  const caregiver = await newAccount(browser, 'CAREGIVER', 'Brice');
  try {
    await linkByQr(patient, caregiver);

    await patient.page.goto('/');
    // Le bouton d'aide est visible sur l'accueil, sans chercher.
    await patient.page.getByTestId('help-bar').click();
    await expect(patient.page.getByText('Salissa n’est pas un service d’urgence')).toBeVisible();
    await expectNoViolations(patient.page, 'choix du besoin');

    await patient.page.getByTestId('help-NO_MEDICATION').click();
    await patient.page.getByRole('button', { name: 'Prévenir mes proches' }).click();
    await expect(patient.page.getByTestId('help-deliveries')).toContainText(
      'Brice a reçu votre demande',
    );
    await expectNoViolations(patient.page, 'suivi de la demande');

    // Brice voit l'alerte, sans le détail du besoin, et s'en occupe.
    await caregiver.page.goto('/');
    await caregiver.page.getByTestId('patient-card').click();
    const alert = caregiver.page.getByTestId('alert').first();
    await expect(alert).toContainText('Awa a demandé de l’aide');
    await expect(alert).not.toContainText(/médicament/i);
    await alert.getByRole('button', { name: 'Je m’en occupe' }).click();

    // Le patient le voit (actualisation automatique).
    await expect(patient.page.getByTestId('help-deliveries')).toContainText('Brice s’en occupe', {
      timeout: 20_000,
    });
  } finally {
    await patient.page.context().close();
    await caregiver.page.context().close();
  }
});

test('hors connexion, la demande d’aide le dit clairement et propose de réessayer', async ({
  browser,
}) => {
  const patient = await newAccount(browser, 'PATIENT', 'Awa');
  try {
    await patient.page.goto('/aide');
    await patient.page.getByTestId('help-CALL_ME').click();
    await patient.page.context().setOffline(true);
    await patient.page.getByRole('button', { name: 'Prévenir mes proches' }).click();
    await expect(patient.page.getByText('La demande n’a pas pu partir')).toBeVisible();
    await patient.page.context().setOffline(false);
    await patient.page.getByRole('button', { name: 'Réessayer' }).click();
    await expect(
      patient.page
        .getByTestId('help-deliveries')
        .or(patient.page.getByText('Vous n’avez pas encore de proche')),
    ).toBeVisible();
  } finally {
    await patient.page.context().close();
  }
});

test('« Je ne me sens pas bien » : les secours passent en premier, avec la mention d’urgence', async ({
  browser,
}) => {
  const patient = await newAccount(browser, 'PATIENT', 'Awa');
  try {
    await patient.page.goto('/aide');
    await patient.page.getByTestId('help-FEEL_UNWELL').click();
    const emergency = patient.page.getByRole('heading', { name: 'Appeler les secours' });
    await expect(emergency).toBeVisible();
    await expect(patient.page.getByText('Salissa n’est pas un service d’urgence')).toBeVisible();
    // Les secours s'affichent avant le bouton qui prévient les proches.
    const secours = await emergency.boundingBox();
    const proches = await patient.page
      .getByRole('button', { name: 'Prévenir mes proches' })
      .boundingBox();
    expect(secours!.y).toBeLessThan(proches!.y);
    await expectNoViolations(patient.page, 'malaise');
  } finally {
    await patient.page.context().close();
  }
});
