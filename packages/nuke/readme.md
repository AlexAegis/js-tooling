# [@alexaegis/nuke](https://github.com/AlexAegis/js-tooling/tree/master/packages/nuke)

[![npm](https://img.shields.io/npm/v/@alexaegis/nuke/latest)](https://www.npmjs.com/package/@alexaegis/nuke)
[![ci](https://github.com/AlexAegis/js-tooling/actions/workflows/cicd.yml/badge.svg)](https://github.com/AlexAegis/js-tooling/actions/workflows/cicd.yml)
[![codacy](https://app.codacy.com/project/badge/Grade/7939332dc9454dc1b0529e720ff902e6)](https://www.codacy.com/gh/AlexAegis/js-tooling/dashboard?utm_source=github.com&utm_medium=referral&utm_content=AlexAegis/js-tooling&utm_campaign=Badge_Grade)

A simple cli command that clears build artifacts and caches across a workspace.
It preserves tracked lockfiles (`pnpm-lock.yaml`, `package-lock.json`) unless
`--force` is set, and can keep `node_modules` intact.

## Options

```sh
--skipNodeModules, --keep-node-modules - skip removing node_modules
--force                                - also remove tracked lockfiles
```
