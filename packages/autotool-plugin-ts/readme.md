# [@alexaegis/autotool-plugin-ts](https://github.com/AlexAegis/js-tooling/tree/master/packages/autotool-plugin-ts)

[![npm](https://img.shields.io/npm/v/@alexaegis/autotool-plugin-ts/latest)](https://www.npmjs.com/package/@alexaegis/autotool-plugin-ts)
[![ci](https://github.com/AlexAegis/js-tooling/actions/workflows/cicd.yml/badge.svg)](https://github.com/AlexAegis/js-tooling/actions/workflows/cicd.yml)
[![codacy](https://app.codacy.com/project/badge/Grade/7939332dc9454dc1b0529e720ff902e6)](https://www.codacy.com/gh/AlexAegis/js-tooling/dashboard?utm_source=github.com&utm_medium=referral&utm_content=AlexAegis/js-tooling&utm_campaign=Badge_Grade)

Typescript config setup

## Package tsconfig flavours

Each package whose archetype has `language` `ts` or `js` gets a `tsconfig.json`
that extends one config of `@alexaegis/ts`, chosen by the `archetype` field of
its `package.json`:

- `react`: a `ts` package on the `web` platform with a React-based framework,
  such as `react` or `remotion`. It also gets `@types/react`. React on the
  `node` platform keeps the node flavour, because `react.json` extends
  `web.json` and has no Node types. React in a `js` package keeps the web
  flavour.
- `web`: other `web` packages.
- `node`: `node` packages and packages without platform and framework.

Svelte packages get their tsconfig from `@alexaegis/autotool-plugin-svelte`.
`@alexaegis/workspace-tools` contains the list of React-based frameworks
(`reactFrameworkPattern`) and the selection (`isReactArchetype`), so every
plugin selects the same packages.
