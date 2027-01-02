import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['build/', '.netlify/'] },
  js.configs.recommended,
  // ── Browser code ──
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: { globals: globals.browser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' },
  },
  // ── Server and config ──
  { files: ['**/*.mjs'], languageOptions: { globals: globals.node } },
  { files: ['src/**/*.test.js'], languageOptions: { globals: globals.node } },
];
