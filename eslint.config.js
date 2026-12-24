// AI-generated (Claude)
// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// Each layer of src/ may import from the ones before it and from itself. What two layers
// need belongs in the lower one.
//
//   models      pure data and rules: no React, no files, no native module
//   lib         the native module, files, the network, the stores around them
//   queries     what the screens read and change, through React Query
//   hooks       React glue without a look
//   components  looks without a feature
//   features    the screens
//   app         routes: which screen, in which stack. A route imports no other route
const LAYERS = [
  ['i18n', 'constants'],
  ['models'],
  ['lib'],
  ['queries'],
  ['hooks'],
  ['components', 'widgets'],
  ['features'],
  ['app'],
];

// The native modules are reached through src/lib and src/queries, which know what goes with a
// call: saving, the undo history, the caches, a thread. A component may still wrap a view of
// one that draws.
const NATIVE = [
  { layers: ['hooks', 'features', 'app', 'widgets'], from: './modules/**' },
  { layers: ['components'], from: './modules/ssrf-core/**' },
].map(({ layers, from }) => ({
  target: layers.map((name) => `./src/${name}/**/!(*.test).{ts,tsx}`),
  from,
  message: 'Reach the native modules through src/lib or src/queries.',
}));

const zones = LAYERS.flatMap((layer, index) =>
  layer.map((name) => ({
    target: `./src/${name}/**/!(*.test).{ts,tsx}`,
    from: LAYERS.slice(index + 1).flatMap((above) => above.map((other) => `./src/${other}/**`)),
    message: 'See the layers in eslint.config.js.',
  })),
).filter((zone) => zone.from.length > 0);

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    files: ['src/**/*.{ts,tsx}', 'modules/*/src/**/*.ts'],
    rules: {
      'import/no-restricted-paths': [
        'error',
        {
          zones: [
            ...zones,
            ...NATIVE,
            { target: './src/app/**', from: './src/app/**' },
            {
              target: './modules/**',
              from: './src/**',
              message: 'A native module says what it exchanges; the app takes it from there.',
            },
          ],
        },
      ],
    },
  },
  {
    // What is started and not waited for says so, with `void`: a write that is not done when
    // the next line runs, or a failure nobody hears of, is easy to miss otherwise.
    files: ['src/**/*.{ts,tsx}', 'modules/*/src/**/*.ts'],
    ignores: ['**/*.test.ts'],
    languageOptions: { parserOptions: { projectService: true } },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
]);
