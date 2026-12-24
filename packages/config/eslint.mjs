import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';
import vue from 'eslint-plugin-vue';

/**
 * @param {{ vue?: boolean, node?: boolean, browser?: boolean, tsconfigRootDir: string }} options
 */
export function createConfig(options) {
  const configs = [
    {
      ignores: ['dist/**', 'dist-worker/**', 'coverage/**', 'node_modules/**', 'src/generated/**'],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
  ];
  if (options.vue) {
    configs.push(...vue.configs['flat/recommended']);
  }
  configs.push({
    files: ['**/*.{ts,vue,js,mjs}'],
    languageOptions: {
      globals: {
        ...(options.node ? globals.node : {}),
        ...(options.browser ? globals.browser : {}),
      },
      parserOptions: {
        ...(options.vue ? { parser: tseslint.parser } : {}),
        tsconfigRootDir: options.tsconfigRootDir,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-console': 'error',
      ...(options.vue
        ? { 'vue/multi-word-component-names': 'off', 'vue/require-default-prop': 'off' }
        : {}),
    },
  });
  configs.push(prettier);
  return configs;
}
