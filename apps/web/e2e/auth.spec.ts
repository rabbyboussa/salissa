import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Parcours réels contre l'API (SMS simulé). À lancer avec la pile Docker démarrée :
 *   E2E_BASE_URL=http://localhost:5173 pnpm --filter @salissa/web test:e2e auth
 */
test.skip(!process.env['E2E_BASE_URL'], 'Nécessite la pile Docker (E2E_BASE_URL).');

function randomIp(): string {
  const part = () => Math.floor(Math.random() * 250) + 1;
  return `10.${part()}.${part()}.${part()}`;
}

// Chaque test se présente avec sa propre adresse : les limites par IP de l'API restent actives
// sans que les tests se gênent entre eux (en dev, le proxy transmet cet en-tête tel quel).
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ 'X-Forwarded-For': randomIp() });
});

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

function randomPhone(): string {
  const digits = String(Math.floor(Math.random() * 10_000_000)).padStart(7, '0');
  return `06 ${digits.slice(0, 3)} ${digits.slice(3, 5)} ${digits.slice(5)}`;
}

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(
    results.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
    })),
  ).toEqual([]);
}

async function typeDigits(page: Page, label: string, digits: string): Promise<void> {
  await page.getByLabel(`${label} 1 / 6`, { exact: true }).click();
  await page.keyboard.type(digits);
}

async function lastCode(page: Page, phone: string): Promise<string> {
  let code: string | undefined;
  await expect
    .poll(async () => {
      const response = await page.request.get(
        `/api/v1/dev/last-sms?phone=${encodeURIComponent(phone)}`,
      );
      const { body } = (await response.json()) as { body: string | null };
      code = body?.match(/\b(\d{6})\b/)?.[1];
      return code;
    })
    .toBeTruthy();
  return code as string;
}

async function register(
  page: Page,
  phone: string,
  name: string,
  pin: string,
  role: RegExp = /Je suis un traitement/,
): Promise<void> {
  await page.goto('/inscription');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Quel est votre numéro de téléphone ?',
  );
  await page.getByLabel('Votre numéro de téléphone').fill(phone);
  await page.getByRole('button', { name: 'Recevoir le code par SMS' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entrez le code reçu par SMS');
  await typeDigits(page, 'Code reçu par SMS', await lastCode(page, phone));
  await page.getByRole('button', { name: 'Vérifier le code' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Comment vous appelez-vous ?');
  await page.getByLabel('Votre prénom').fill(name);
  await page.getByRole('button', { name: 'Continuer' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Qui utilise Salissa ?');
  await page.getByRole('radio', { name: role }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Comment voulez-vous vous connecter ?',
  );
  await page.getByRole('radio', { name: /code PIN/ }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choisissez votre code PIN');
  await typeDigits(page, 'Code PIN', pin);
  await typeDigits(page, 'Répétez le code PIN', pin);
  await page.getByRole('button', { name: 'Continuer' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Votre accord');
}

test('inscription complète, déconnexion puis connexion par code PIN', async ({ page }) => {
  const phone = randomPhone();
  await register(page, phone, 'Awa', '482915');
  await expectNoViolations(page);

  await page.getByRole('checkbox', { name: /garde mes informations de santé/ }).click();
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bonjour Awa');

  // Aucun jeton n'est lisible par le script de la page.
  const visibleCookies = await page.evaluate(() => document.cookie);
  expect(visibleCookies).not.toContain('salissa_at');
  expect(visibleCookies).not.toContain('salissa_rt');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/token|jeton/i);

  await page.getByRole('link', { name: 'Compte', exact: true }).click();
  await expect(page.getByText(/Téléphone : /)).toBeVisible();
  await page.getByRole('button', { name: 'Me déconnecter' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Se connecter');

  await page.getByLabel('Votre numéro de téléphone').fill(phone);
  await typeDigits(page, 'Votre code PIN', '482915');
  await page.getByRole('button', { name: 'Me connecter' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bonjour Awa');
});

test('sans accord sur les données de santé, le compte n’est pas créé', async ({ page }) => {
  await register(page, randomPhone(), 'Moïse', '482915');
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByText('Cet accord est nécessaire pour créer le compte.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Votre accord');
});

test('un code PIN trop simple est refusé et ramène à la bonne question', async ({ page }) => {
  await register(page, randomPhone(), 'Lise', '111111');
  await page.getByRole('checkbox', { name: /garde mes informations de santé/ }).click();
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choisissez votre code PIN');
  await expect(page.getByText(/trop simple/)).toBeVisible();
});

test('connexion sur un appareil inconnu : le code PIN est refusé, le numéro est conservé', async ({
  page,
}) => {
  await page.goto('/connexion');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Se connecter');
  await expectNoViolations(page);

  const phone = randomPhone();
  await page.getByLabel('Votre numéro de téléphone').fill(phone);
  await typeDigits(page, 'Votre code PIN', '482915');
  await page.getByRole('button', { name: 'Me connecter' }).click();
  await expect(page.getByText(/connectez-vous d’abord avec un code SMS/).first()).toBeVisible();
  await expect(page.getByLabel('Votre numéro de téléphone')).toHaveValue(phone);
});

test('une page protégée renvoie vers la connexion', async ({ page }) => {
  await page.goto('/compte');
  await expect(page).toHaveURL(/\/connexion\?redirect=(%2F|\/)compte/);
});

test('inscription assistée : l’aidant lance, le proche active avec son propre code', async ({
  page,
  browser,
}) => {
  await register(page, randomPhone(), 'Brice', '482915', /J’aide un proche/);
  await page.getByRole('checkbox', { name: /garde mes informations de santé/ }).click();
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bonjour Brice');

  await page.goto('/proches/ajouter');
  const relativePhone = randomPhone();
  await page.getByLabel('Prénom de votre proche').fill('Mireille');
  await page.getByLabel('Numéro de téléphone de votre proche').fill(relativePhone);
  await page.getByRole('button', { name: 'Envoyer le code à mon proche' }).click();
  await expect(page.getByText('Le code est envoyé')).toBeVisible();
  await expectNoViolations(page);

  // Le proche utilise son propre téléphone : un autre navigateur, sans aucune session.
  const relativeContext = await browser.newContext({
    baseURL: process.env['E2E_BASE_URL'] ?? '',
    extraHTTPHeaders: { 'X-Forwarded-For': randomIp() },
  });
  const relative = await relativeContext.newPage();
  await relative.goto('/activer');
  await relative.getByLabel('Votre numéro de téléphone').fill(relativePhone);
  await relative.getByRole('button', { name: 'Continuer' }).click();
  await typeDigits(relative, 'Code reçu par SMS', await lastCode(relative, relativePhone));
  await relative.getByRole('button', { name: 'Continuer' }).click();
  await relative.getByRole('radio', { name: /code PIN/ }).click();
  await relative.getByRole('button', { name: 'Continuer' }).click();
  await typeDigits(relative, 'Code PIN', '593847');
  await typeDigits(relative, 'Répétez le code PIN', '593847');
  await relative.getByRole('button', { name: 'Continuer' }).click();
  await relative.getByRole('checkbox', { name: /garde mes informations de santé/ }).click();
  await relative.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(relative.getByRole('heading', { level: 1 })).toHaveText('Bonjour Mireille');
  await relativeContext.close();
});

test('un patient n’a pas accès à l’ouverture de compte pour un proche', async ({ page }) => {
  await register(page, randomPhone(), 'Awa', '482915');
  await page.getByRole('checkbox', { name: /garde mes informations de santé/ }).click();
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bonjour Awa');
  await page.goto('/proches/ajouter');
  // Un patient n'a pas ce droit : retour à l'accueil.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bonjour Awa');
  await expect(page).not.toHaveURL(/proches/);
});

test('un pharmacien doit configurer la vérification en deux étapes', async ({ page }) => {
  // Compte fictif créé par `pnpm --filter @salissa/api seed`.
  await page.goto('/connexion');
  await page.getByLabel('Votre numéro de téléphone').fill('06 000 00 04');
  await page.getByRole('radio', { name: 'Mot de passe' }).click();
  await page.getByLabel('Votre mot de passe').fill('Salissa-demo-2026');
  await page.getByRole('button', { name: 'Me connecter' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Protégez votre compte');
  await expect(page.getByTestId('totp-secret')).toBeVisible();
  await expectNoViolations(page);
  // Tant que le second facteur n'est pas validé, les autres pages restent fermées.
  await page.goto('/compte');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Protégez votre compte');
});
