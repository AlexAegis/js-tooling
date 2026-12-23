import { ConfigArray } from '@eslint/config-array';
import type { Linter } from 'eslint';
import { includeIgnoreFile } from 'eslint/config';
import { realpathSync, statSync } from 'node:fs';
import { basename, dirname, extname, relative, resolve, sep } from 'node:path';
import { emptyProgramParser } from './empty-program.parser.js';
import { minLinesRule } from './min-lines.rule.js';
import { listProjectFiles, startsWithShebang } from './project-files.function.js';
import { SOURCE_EXTENSIONS } from './source-extensions.const.js';

export const MAX_FILE_LINES = 420;

const ESLINT_DEFAULT_IGNORES = {
	name: 'file-lines/eslint-default-ignores',
	ignores: ['**/node_modules/', '.git/'],
};

export interface FileLinesOptions {
	/**
	 * Exact line counts of the files that are longer than the limit today, by
	 * their shortest path from the working directory. Any other count is an
	 * error.
	 */
	ceilings?: Record<string, number>;
	/**
	 * Patterns of more files to check, next to the known source extensions and
	 * the files that start with a shebang.
	 */
	files?: string[];
	/**
	 * Patterns of files to leave out, next to those in `.gitignore` files.
	 */
	ignores?: string[];
}

export interface FileLinesConfig extends Linter.Config {
	name: string;
}

const escapeGlob = (path: string): string => path.replaceAll(/[!#()*+?@[\\\]{}]/g, String.raw`\$&`);

const toProjectPath = (path: string): string => relative('', path).split(sep).join('/');

const isFileOutsideLinkedFolders = (path: string): boolean =>
	statSync(resolve(path), { throwIfNoEntry: false })?.isFile() === true &&
	realpathSync(resolve(dirname(path))) === resolve(realpathSync(process.cwd()), dirname(path));

const assertCeilingsAreInUse = (
	ceilings: Record<string, number>,
	checkedFiles: Pick<Linter.Config, 'basePath' | 'files' | 'ignores' | 'name'>[],
): void => {
	const matcher = new ConfigArray([ESLINT_DEFAULT_IGNORES, ...checkedFiles], {
		basePath: process.cwd(),
	}).normalizeSync();
	const stalePaths = Object.entries(ceilings)
		.filter(
			([path, lines]) =>
				lines <= MAX_FILE_LINES ||
				path !== toProjectPath(path) ||
				matcher.getConfigStatus(resolve(path)) !== 'matched' ||
				!isFileOutsideLinkedFolders(path),
		)
		.map(([path]) => path);
	if (stalePaths.length > 0) {
		throw new Error(
			`A ceiling needs the shortest path of a checked file and more than ${String(MAX_FILE_LINES)} lines: ${stalePaths.join(', ')}`,
		);
	}
};

/**
 * ESLint config that limits source files in any language to
 * {@link MAX_FILE_LINES} lines. Use it in a config file of its own, because it
 * replaces the parser of every file that it checks.
 */
export const fileLines = ({
	ceilings = {},
	files = [],
	ignores = [],
}: FileLinesOptions = {}): FileLinesConfig[] => {
	const projectFiles = listProjectFiles(process.cwd());
	const scripts = projectFiles
		.filter((path) => !SOURCE_EXTENSIONS.includes(extname(path).slice(1)))
		.filter((path) => startsWithShebang(path))
		.map((path) => escapeGlob(toProjectPath(path)));

	const ignored = [
		...projectFiles
			.filter((path) => basename(path) === '.gitignore')
			.toSorted((a, b) => a.split(sep).length - b.split(sep).length)
			.map((path) => ({
				...includeIgnoreFile(path),
				name: `file-lines/${toProjectPath(path)}`,
				basePath: dirname(path),
			})),
		{ name: 'file-lines/ignores', ignores },
	];
	const checked = {
		name: 'file-lines/limit',
		files: [`**/*.{${SOURCE_EXTENSIONS.join(',')}}`, ...scripts, ...files],
	};
	assertCeilingsAreInUse(ceilings, [...ignored, checked]);

	return [
		...ignored,
		{
			...checked,
			plugins: { 'file-lines': { rules: { 'min-lines': minLinesRule } } },
			languageOptions: { parser: emptyProgramParser },
			rules: { 'max-lines': ['error', MAX_FILE_LINES] },
		},
		...Object.entries(ceilings).map(([path, lines]): FileLinesConfig => ({
			name: `file-lines/ceiling/${path}`,
			files: [escapeGlob(path)],
			rules: { 'max-lines': ['error', lines], 'file-lines/min-lines': ['error', lines] },
		})),
	];
};
