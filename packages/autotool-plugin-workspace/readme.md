# [@alexaegis/autotool-plugin-workspace](https://github.com/AlexAegis/js-tooling/tree/master/packages/autotool-plugin-workspace)

[![npm](https://img.shields.io/npm/v/@alexaegis/autotool-plugin-workspace/latest)](https://www.npmjs.com/package/@alexaegis/autotool-plugin-workspace)
[![ci](https://github.com/AlexAegis/js-tooling/actions/workflows/cicd.yml/badge.svg)](https://github.com/AlexAegis/js-tooling/actions/workflows/cicd.yml)
[![codacy](https://app.codacy.com/project/badge/Grade/7939332dc9454dc1b0529e720ff902e6)](https://www.codacy.com/gh/AlexAegis/js-tooling/dashboard?utm_source=github.com&utm_medium=referral&utm_content=AlexAegis/js-tooling&utm_campaign=Badge_Grade)

## packageManager

This plugin writes the `packageManager` field of the root `package.json`. The
same or a newer version of the same package manager stays with its hash, so an
update by `npm-check-updates` keeps matching the lockfile.

## pnpm-workspace.yaml

This plugin writes the `pnpm-workspace.yaml` template when the file does not
exist or contains the `managed-by-autotool` marker. Extra mapping keys in an
existing file (including nested keys such as `overrides.vite`) are preserved
with their leading comments. When a key exists in both files, the template value
takes precedence unless both values are mappings, which merge recursively.

- Existing comments above keys defined in the template are dropped. Template
  comments are kept.
- Keys removed in a newer template remain in existing files until deleted
  manually.
- If a managed file fails to parse or is not a YAML mapping, autotool overwrites
  it with the template without preserving existing keys.
- If the merged YAML cannot be serialized (for example, when a preserved alias
  references a missing or reordered anchor), autotool logs a warning and leaves
  the file unchanged.
