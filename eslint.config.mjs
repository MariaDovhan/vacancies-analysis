import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettierConfig from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/build/**',
      '**/node_modules/**',
      '**/coverage/**',
      '**/.turbo/**',
      'apps/backend/prisma/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettierConfig,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        TextDecoder: 'readonly',
      },
    },
  },
  {
    files: ['apps/backend/src/prisma/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '../market',
                '../market/**',
                '../analytics',
                '../analytics/**',
                '../ingestion',
                '../ingestion/**',
                '../scheduled-jobs',
                '../scheduled-jobs/**',
              ],
              message:
                'Prisma module must not import domain or orchestration modules (market, analytics, ingestion, scheduled-jobs).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/backend/src/ingestion/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '../market',
                '../market/**',
                '../analytics',
                '../analytics/**',
                '../scheduled-jobs',
                '../scheduled-jobs/**',
              ],
              message:
                'Ingestion module may only import PrismaModule, not market, analytics, or scheduled-jobs.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/backend/src/market/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '../ingestion',
                '../ingestion/**',
                '../analytics',
                '../analytics/**',
                '../scheduled-jobs',
                '../scheduled-jobs/**',
              ],
              message:
                'Market module may only import PrismaModule, not ingestion, analytics, or scheduled-jobs.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/backend/src/analytics/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '../ingestion',
                '../ingestion/**',
                '../market',
                '../market/**',
                '../scheduled-jobs',
                '../scheduled-jobs/**',
              ],
              message:
                'Analytics module may only import PrismaModule, not ingestion, market, or scheduled-jobs.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/backend/src/scheduled-jobs/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../prisma', '../prisma/**'],
              message:
                'Scheduled-jobs module must interact with data through ingestion, market, and analytics modules rather than importing PrismaModule directly.',
            },
          ],
        },
      ],
    },
  },
);
