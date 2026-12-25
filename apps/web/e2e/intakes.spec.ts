import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Scénario 1 : le patient confirme une prise sans réseau ; au retour du réseau, la prise est enregistrée une seule fois.
 * Compte de démonstration du seed (`pnpm --filter @salissa/api seed`), API réelle :
 *   E2E_BASE_URL=http://localhost:5173 pnpm --filter @salissa/web test:e2e intakes --workers=1
 * (un seul compte de démonstration : les projets ne doivent pas tourner en parallèle)
 */
test.skip(!process.env['E2E_BASE_URL'], 'Nécessite la pile (E2E_BASE_URL).');

const PHONE = '06 000 00 01';
const PASSWORD = 'Salissa-demo-2026';

function randomIp(): string {
  const part = () => Math.floor(Math.random() * 250) + 1;
  return `10.${part()}.${part()}.${part()}`;
}

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ 'X-Forwarded-For': randomIp() });
});

async function csrf(request: APIRequestContext): Promise<string> {
  await request.get('/api/v1/auth/csrf');
  const state = await request.storageState();
  return state.cookies.find((cookie) => cookie.name === 'salissa_csrf')?.value ?? '';
}

async function api<T>(
  request: APIRequestContext,
  method: 'post' | 'patch' | 'get',
  path: string,
  data?: unknown,
): Promise<T> {
  const headers = { 'X-CSRF-Token': await csrf(request) };
  const response = await request[method](path, method === 'get' ? {} : { data, headers });
  expect(response.ok(), `${method} ${path} → ${response.status()}`).toBe(true);
  return (await response.json()) as T;
}

/** Heure locale de Brazzaville (UTC+1, sans heure d'été), décalée de `minutes`. */
function localTime(minutes: number): string {
  const date = new Date(Date.now() + minutes * 60_000 + 3_600_000);
  return date.toISOString().slice(11, 16);
}

async function loginAndCreateTreatment(page: Page, name: string): Promise<string> {
  const request = page.request;
  await api(request, 'post', '/api/v1/auth/login', {
    phone: PHONE,
    credential: { type: 'PASSWORD', value: PASSWORD },
  });
  const treatment = await api<{ id: string }>(request, 'post', '/api/v1/treatments', {
    name,
    form: 'comprimé',
    dosageText: '500 mg',
    quantityPerIntake: 1,
    meal: 'DURING',
    startsOn: new Date().toISOString().slice(0, 10),
    stockQuantity: 20,
    schedule: { kind: 'DAILY', localTimes: [localTime(3)] },
  });
  return treatment.id;
}

test('prise confirmée sans réseau, envoyée une seule fois au retour du réseau', async ({
  page,
  context,
}) => {
  const name = `Médicament E2E ${Date.now()}`;
  const treatmentId = await loginAndCreateTreatment(page, name);
  try {
    await page.goto('/');
    const card = page.getByTestId('current-intake');
    await expect(card).toContainText(name);

    // La barre du bas est fixée en bas de l'écran : on centre le dernier bouton de la carte pour que l'analyse ne voie pas de bouton à moitié caché.
    await page
      .getByRole('button', { name: 'Je saute cette prise' })
      .evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      results.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target.join(' ') + ' ' + n.failureSummary?.slice(0, 160)),
      })),
    ).toEqual([]);

    await context.setOffline(true);
    await page.getByRole('button', { name: 'J’ai pris mon médicament' }).click();
    await expect(page.getByTestId('just-taken')).toBeVisible();
    await expect(page.getByText('pas encore envoyée').first()).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByText('pas encore envoyée')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('just-taken')).toBeVisible();

    const today = await api<{ items: { treatmentId: string; status: string }[] }>(
      page.request,
      'get',
      '/api/v1/intakes/today',
    );
    const mine = today.items.filter((item) => item.treatmentId === treatmentId);
    // « Aujourd'hui et demain » : la prise de demain reste prévue, celle d'aujourd'hui est prise une seule fois.
    expect(mine.filter((item) => item.status === 'TAKEN')).toHaveLength(1);
    expect(mine.filter((item) => item.status === 'PLANNED')).toHaveLength(1);
  } finally {
    await api(page.request, 'patch', `/api/v1/treatments/${treatmentId}`, { status: 'ARCHIVED' });
  }
});

test('les écrans du patient s’affichent sans violation d’accessibilité', async ({ page }) => {
  const name = `Médicament E2E ${Date.now()}`;
  const treatmentId = await loginAndCreateTreatment(page, name);
  try {
    for (const path of ['/traitements', '/traitements/nouveau', '/agenda', '/rappels']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      // Barre du bas et bandeau d'aide sont fixés à l'écran : on analyse page déroulée en bas, comme le lit une personne qui va au bout.
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        results.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.slice(0, 2).map((n) => n.target.join(' ')),
        })),
        path,
      ).toEqual([]);
    }
  } finally {
    await api(page.request, 'patch', `/api/v1/treatments/${treatmentId}`, { status: 'ARCHIVED' });
  }
});
