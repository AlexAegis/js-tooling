# [@alexaegis/lint-file-lines](https://github.com/AlexAegis/js-tooling/tree/master/packages/lint-file-lines)

[![npm](https://img.shields.io/npm/v/@alexaegis/lint-file-lines/latest)](https://www.npmjs.com/package/@alexaegis/lint-file-lines)
[![ci](https://github.com/AlexAegis/js-tooling/actions/workflows/cicd.yml/badge.svg)](https://github.com/AlexAegis/js-tooling/actions/workflows/cicd.yml)

ESLint config that limits source files in any language to 420 lines.

ESLint finds the files and counts their lines with its rule `max-lines`. This
config gives it a parser that accepts any text, so it also checks Rust, Python
or shell files.

## Usage

Install `eslint` and this package. Write the config into a file of its own, such
as `file-lines.config.js`. It replaces the parser of every file that it checks,
so the rules of another config do not work next to it.

```js
import { fileLines } from '@alexaegis/lint-file-lines';

export default fileLines();
```

```json
{
  "scripts": {
    "lint:lines": "eslint --config file-lines.config.js ."
  }
}
```

Run it from the folder of the config file.

## Checked files

- files with a known source extension, listed in
  [`source-extensions.const.ts`](https://github.com/AlexAegis/js-tooling/blob/master/packages/lint-file-lines/src/source-extensions.const.ts)
- files that start with a shebang, such as `.githooks/pre-commit`
- files that match a pattern of the option `files`

Files that a `.gitignore` file of the project ignores are left out, also in a
folder without a Git repository. Comments such as `eslint-disable` have no
effect.

- A folder with a `CACHEDIR.TAG`, such as Cargo's `target`, is not searched for
  scripts.
- A link to a file with a source extension counts as a file of its own.
- A file that cannot be read counts as a script. ESLint then stops with exit
  code 2, unless the file is ignored.

## Options

```js
export default fileLines({
  ceilings: { 'src/parser.rs': 612 },
  files: ['**/*.css'],
  ignores: ['vendor/**'],
});
```

- `ceilings`: the exact line counts of files that are too long today, by their
  shortest path from the working directory, such as `src/parser.rs`. A file
  above its ceiling fails. A file below it fails too, until you lower or remove
  the ceiling. A ceiling for a file that is not checked, or one at 420 or less,
  stops ESLint with exit code 2.
- `files`: patterns of more files to check.
- `ignores`: patterns of files to leave out.
