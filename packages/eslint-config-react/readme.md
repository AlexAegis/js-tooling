# @alexaegis/eslint-config-react

ESLint rules for React components, a layer on top of
`@alexaegis/eslint-config-core`. Use it after the core config:

```js
import eslintConfigCore from '@alexaegis/eslint-config-core';
import eslintConfigReact from '@alexaegis/eslint-config-react';

export default [...eslintConfigCore, ...eslintConfigReact];
```

`@alexaegis/autotool-plugin-eslint` writes this config into React packages.

## Rules

- `@eslint-react/eslint-plugin`, preset `strict-type-checked`, for TypeScript
  files, at the `strictTypeChecked` level of the core config. It includes the
  hooks rules `rules-of-hooks` and `exhaustive-deps`, so
  `eslint-plugin-react-hooks` is not needed. JavaScript files get no React
  rules.
- `@typescript-eslint/no-misused-promises` accepts a promise returning function
  in a JSX attribute, such as an async `onClick` handler.

`eslint-plugin-react` is not used: its latest release supports ESLint only up to
version 9.

The core config keeps `unicorn/no-null`. It allows `useRef(null)`. Elsewhere
write `undefined`: a component can return `undefined`, and a state or a context
without a value is `undefined`.

This package is ESM only, unlike the other config packages. Its `vite.config.ts`
builds only the `es` format and is not managed by autotool. Cause:
`@eslint-react/eslint-plugin` exports only an `import` condition, so a CommonJS
build cannot load it.
