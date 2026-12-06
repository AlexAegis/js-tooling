# [@alexaegis/autotool-plugin-eslint](https://github.com/AlexAegis/js-tooling/tree/master/packages/autotool-plugin-eslint)

[![npm](https://img.shields.io/npm/v/@alexaegis/autotool-plugin-eslint/latest)](https://www.npmjs.com/package/@alexaegis/autotool-plugin-eslint)
[![ci](https://github.com/AlexAegis/js-tooling/actions/workflows/cicd.yml/badge.svg)](https://github.com/AlexAegis/js-tooling/actions/workflows/cicd.yml)
[![codacy](https://app.codacy.com/project/badge/Grade/7939332dc9454dc1b0529e720ff902e6)](https://www.codacy.com/gh/AlexAegis/js-tooling/dashboard?utm_source=github.com&utm_medium=referral&utm_content=AlexAegis/js-tooling&utm_campaign=Badge_Grade)

## Package eslint configs

Each package with an `archetype` field gets an `eslint.config.js` with the core
and vitest configs and at most one of these layers, chosen by that field. When a
layer applies, its config package is also added as a `devDependency`:

- `@alexaegis/eslint-config-react`: a `ts` package on the `web` platform with a
  React-based framework, such as `react` or `remotion`.
- `@alexaegis/eslint-config-svelte`: a package whose framework matches `svelte`,
  such as `svelte` or `sveltekit`.
- No layer: other packages, React on the `node` platform and React in a `js`
  package included.

The selection of React packages (`isReactArchetype`) comes from
`@alexaegis/workspace-tools`, so this plugin and `@alexaegis/autotool-plugin-ts`
select the same packages.

`@alexaegis/vite` and `@alexaegis/vitest` get only the core config.
`@alexaegis/eslint-config-vitest` builds with them, so a dependency on it would
make a cycle.
