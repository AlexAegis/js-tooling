# [@alexaegis/autotool-plugin-workspace](https://github.com/AlexAegis/js-tooling/tree/master/packages/autotool-plugin-workspace)

[![npm](https://img.shields.io/npm/v/@alexaegis/autotool-plugin-workspace/latest)](https://www.npmjs.com/package/@alexaegis/autotool-plugin-workspace)
[![ci](https://github.com/AlexAegis/js-tooling/actions/workflows/cicd.yml/badge.svg)](https://github.com/AlexAegis/js-tooling/actions/workflows/cicd.yml)
[![codacy](https://app.codacy.com/project/badge/Grade/7939332dc9454dc1b0529e720ff902e6)](https://www.codacy.com/gh/AlexAegis/js-tooling/dashboard?utm_source=github.com&utm_medium=referral&utm_content=AlexAegis/js-tooling&utm_campaign=Badge_Grade)

## pnpm-workspace.yaml

Writes the template into a `pnpm-workspace.yaml` that has the
`managed-by-autotool` mark, or that does not exist yet. Mapping keys of the
existing file that the template lacks stay, also nested ones such as
`overrides.vite`, with the comment above them. On a key that both define, the
template value wins. When both values are mappings, they merge by the same
rules.

- A comment above a key that the template also defines is dropped. The comment
  of the template stays.
- A key that an older template wrote and a newer template dropped also stays.
  Remove it by hand.
- A managed file that does not parse, or that is not a mapping, gets the
  template, without kept keys.
- When the kept keys cannot be written, such as an alias whose anchor is not
  kept or now comes after it, the file stays unchanged and autotool warns.
