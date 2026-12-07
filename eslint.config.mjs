import js from '@eslint/js';

export default [
  {
    ignores: ['dist/**', 'node_modules/**', '.netlify/**'],
  },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: {
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        localStorage: 'readonly',
        fetch: 'readonly',
        URL: 'readonly',
        IntersectionObserver: 'readonly',
        requestAnimationFrame: 'readonly',
        console: 'readonly',
        process: 'readonly',
        self: 'readonly',
        caches: 'readonly',
        Buffer: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'always'],
      'prefer-const': 'error',
      'no-var': 'error',
      'no-nested-ternary': 'error',
      'object-shorthand': 'error',
      complexity: ['error', 12],
      'max-depth': ['error', 3],
      'max-lines-per-function': ['error', { max: 65, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ['tests/**/*.mjs'],
    rules: {
      'max-lines-per-function': 'off',
      complexity: 'off',
    },
  },
];
