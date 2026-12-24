import { defineConfig, devices } from '@playwright/test';

const port = 5174;
// Les tests d'authentification passent par l'API réelle : l'origine doit être celle qu'elle autorise
// (CORS_ORIGINS). Sans E2E_BASE_URL, on lance Vite seul (suffisant pour le design system).
const externalBaseUrl = process.env['E2E_BASE_URL'];

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: externalBaseUrl ?? `http://localhost:${port}`,
    locale: 'fr-FR',
    timezoneId: 'Africa/Brazzaville',
  },
  webServer: externalBaseUrl
    ? undefined
    : {
        command: `pnpm exec vite --port ${port} --strictPort`,
        url: `http://localhost:${port}`,
        reuseExistingServer: !process.env['CI'],
        timeout: 60_000,
      },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 5'], viewport: { width: 360, height: 740 } } },
    { name: 'mobile-320', use: { ...devices['Pixel 5'], viewport: { width: 320, height: 640 } } },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
});
