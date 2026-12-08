import { globalIgnores } from 'eslint/config'
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import pluginVue from 'eslint-plugin-vue'
import skipFormatting from '@vue/eslint-config-prettier/skip-formatting'

const itemRaw = {
  selector: "MemberExpression[object.name='item'][property.name='raw']",
  message: 'Vuetify 4: slot `item` is the row object itself; it has no `.raw`.',
}

export default defineConfigWithVueTs(
  { name: 'app/files-to-lint', files: ['**/*.{ts,mts,tsx,vue}'] },
  globalIgnores(['**/dist/**', '**/coverage/**', '**/node_modules/**']),
  pluginVue.configs['flat/recommended'],
  vueTsConfigs.recommendedTypeChecked,
  {
    name: 'app/rules',
    rules: {
      'vue/multi-word-component-names': 'off',
      'vue/block-lang': ['error', { script: { lang: 'ts' } }],
      'vue/component-api-style': ['error', ['script-setup']],
      'vue/define-macros-order': 'error',
      'vue/no-unused-refs': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    // AGENTS.md "Things Claude gets wrong": Vuetify 4 uses MD3 type classes, and slot `item` has no `.raw`.
    name: 'app/agents-md-rules',
    rules: {
      'vue/no-restricted-class': [
        'error',
        ...[
          'h1',
          'h2',
          'h3',
          'h4',
          'h5',
          'h6',
          'caption',
          'subtitle-1',
          'subtitle-2',
          'overline',
          'body-1',
          'body-2',
        ].map((c) => `text-${c}`),
      ],
      'vue/no-restricted-syntax': ['error', itemRaw],
      'no-restricted-syntax': ['error', itemRaw],
    },
  },
  {
    // Warnings are errors: an eslint-disable comment is reported instead of obeyed. @ts-ignore is already an error
    // (@typescript-eslint/ban-ts-comment).
    name: 'app/no-inline-config',
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' },
  },
  {
    name: 'app/tests',
    files: ['src/**/__tests__/**'],
    rules: { '@typescript-eslint/unbound-method': 'off' },
  },
  skipFormatting,
)
