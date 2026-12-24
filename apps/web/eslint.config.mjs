import globals from 'globals';
import { createConfig } from '@salissa/config/eslint';

export default [
  ...createConfig({ vue: true, browser: true, tsconfigRootDir: import.meta.dirname }),
  {
    // Scripts d'outillage exécutés par Node.
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
    rules: { 'no-console': 'off' },
  },
];
