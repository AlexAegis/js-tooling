// For the glob features check out https://github.com/micromatch/micromatch
import { groupByCommonNearestFile } from '@alexaegis/fs';
import type { Configuration } from 'lint-staged';
import { join } from 'node:path';

const prettierCommand = 'prettier --check';
const tscCommand = 'tsc --noEmit';

const eslintSingleFileCommand = 'eslint --max-warnings=0 --no-warn-ignored';
const markdownCommand = 'remark --frail --no-stdout --silently-ignore';

export const quoteProjectPath = (projectPath: string): string => {
	const normalized = projectPath.replaceAll('\\', '/');
	if (normalized.includes('"') && normalized.includes("'")) {
		throw new Error(
			`Cannot quote tsconfig path containing both single and double quotes: ${projectPath}`,
		);
	}
	return normalized.includes('"') ? `'${normalized}'` : `"${normalized}"`;
};

// TODO: explore more optimal settings since eslint is slow when used on files 1 by 1
/**
 * Peek
 * ```js
 *	'*.(ts|js|cts|cjs|mts|mjs|jsx|tsx)|tsconfig*.json)?(x)': tsc,
 *	'*.(ts|js|cts|cjs|mts|mjs)': [eslintSingleFileCommand, prettierCommand],
 *	'*.css': ['stylelint', prettierCommand],
 *	'*.scss': ['stylelint', prettierCommand],
 *	'*.(html|svelte|vue|astro|xml|php)': ['stylelint'],
 *	'*.(html|vue|astro|xml)': [prettierCommand],
 *	'(*.json|.eslintrc|.prettierrc|.stylelintrc|.markdownlintrc)': [
 *		eslintSingleFileCommand,
 *		prettierCommand,
 *	],
 *	'*.svelte': ['svelte-check', prettierCommand],
 *	'*.md': [markdownCommand, prettierCommand],
 *	'*.(yml|yaml)': [prettierCommand],
 * ```
 *
 * ---
 *
 * ```js
 * const prettierCommand = 'prettier --check';
 * const tscCommand = 'tsc --noEmit';
 *
 * const eslintSingleFileCommand = 'eslint --max-warnings=0 --no-ignore';
 * const markdownCommand = 'remark --frail --no-stdout --silently-ignore';
 * ```
 */
export const lintStagedConfig: Configuration = {
	'**/*.(ts|js|cts|cjs|mts|mjs|jsx|tsx|tsconfig*.json)?(x)': (
		filenames: readonly string[],
	): string[] => {
		const groups = groupByCommonNearestFile(filenames as string[], 'tsconfig.json');
		return Object.keys(groups).map(
			(tsRoot) =>
				`${tscCommand} --project ${quoteProjectPath(join(tsRoot, 'tsconfig.json'))}`,
		);
	},
	'**/*.(ts|js|cts|cjs|mts|mjs)': [eslintSingleFileCommand, prettierCommand],
	'*.css': ['stylelint', prettierCommand],
	'*.scss': ['stylelint', prettierCommand],
	'*.(html|svelte|vue|astro|xml|php)': ['stylelint'],
	'*.(html|vue|astro|xml)': [prettierCommand],
	'(*.json|.eslintrc|.prettierrc|.stylelintrc|.markdownlintrc)': [
		eslintSingleFileCommand,
		prettierCommand,
	],
	'*.svelte': ['svelte-check', prettierCommand],
	'*.md': [markdownCommand, prettierCommand],
	'*.(yml|yaml)': [prettierCommand],
};
