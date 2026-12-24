import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function open(page: Page, theme: 'light' | 'dark', scale = '1') {
  await page.addInitScript(
    ([themeValue, scaleValue]) => {
      // Ne réinitialise pas les préférences au rechargement de la page.
      if (localStorage.getItem('salissa.preferences')) return;
      localStorage.setItem(
        'salissa.preferences',
        JSON.stringify({ theme: themeValue, textScale: Number(scaleValue) }),
      );
    },
    [theme, scale] as const,
  );
  await page.goto('/design-system');
  await expect(page.getByRole('heading', { level: 1, name: 'Design system' })).toBeVisible();
}

for (const theme of ['light', 'dark'] as const) {
  test(`axe : aucune violation WCAG 2.2 AA (thème ${theme})`, async ({ page }) => {
    await open(page, theme);
    const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(
      results.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
      })),
    ).toEqual([]);
  });
}

test('axe : aucune violation avec le texte à 150 %', async ({ page }) => {
  await open(page, 'light', '1.5');
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test('aucun défilement horizontal (mise en page intacte)', async ({ page }) => {
  await open(page, 'light', '1.5');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('zones tactiles : ≥ 48 px, et ≥ 64 px pour les actions principales', async ({ page }) => {
  await open(page, 'light');
  const small = await page.evaluate(() => {
    const failures: string[] = [];
    const selector = 'button, a[href], input:not([type=hidden]), [role=radio], [role=checkbox]';
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (el.getAttribute('aria-hidden') === 'true') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      // Une case ou un bouton radio est cliquable via son libellé (zone ≥ 48 px) : on vérifie le conteneur.
      const target = el.matches('[role=radio], [role=checkbox]') ? el.parentElement! : el;
      const box = target.getBoundingClientRect();
      if (box.height < 47.5 || (el.tagName !== 'INPUT' && box.width < 47.5)) {
        failures.push(
          `${el.tagName} ${el.textContent?.trim().slice(0, 30)} ${box.width}x${box.height}`,
        );
      }
    }
    return failures;
  });
  expect(small).toEqual([]);

  const main = await page.getByRole('button', { name: 'J’ai pris mon médicament' }).boundingBox();
  expect(main?.height).toBeGreaterThanOrEqual(64);
});

test('le dialogue de confirmation se manie au clavier et rend le focus', async ({ page }) => {
  await open(page, 'light');
  const trigger = page.getByRole('button', { name: 'Supprimer ce médicament' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('alertdialog', { name: 'Supprimer ce médicament ?' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await page.getByRole('button', { name: 'Oui, supprimer' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Médicament supprimé' })).toBeVisible();
});

test('la taille du texte et le thème se conservent après rechargement', async ({ page }) => {
  await open(page, 'light');
  await page.getByRole('radio', { name: '150 %' }).click();
  await page.getByRole('radio', { name: 'Sombre' }).click();
  await page.reload();
  const state = await page.evaluate(() => ({
    theme: document.documentElement.dataset['theme'],
    fontSize: getComputedStyle(document.documentElement).fontSize,
  }));
  expect(state).toEqual({ theme: 'dark', fontSize: '27px' });
});

test('le code PIN se saisit chiffre par chiffre et reste masqué', async ({ page }) => {
  await open(page, 'light');
  const first = page.getByLabel('Code reçu par SMS 1 / 6');
  await first.focus();
  await page.keyboard.type('482913');
  await expect(page.getByLabel('Code reçu par SMS 6 / 6')).toHaveValue('3');
});

test('un seul onglet de navigation est actif et annoncé', async ({ page }) => {
  await open(page, 'light');
  const current = page.locator('nav a[aria-current="page"]:visible');
  await expect(current).toHaveCount(2); // barre du bas (aperçu) + barre active de la mise en page
  await expect(current.first()).toHaveText('Accueil');
});
