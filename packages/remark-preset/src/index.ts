import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import remarkGfm from 'remark-gfm';
import remarkLint from 'remark-lint';
import remarkLintListItemIndent from 'remark-lint-list-item-indent';
import remarkLintListItemSpacing from 'remark-lint-list-item-spacing';
import remarkLintNoDuplicateHeadings from 'remark-lint-no-duplicate-headings';
import remarkLintNoDuplicateHeadingsInSection from 'remark-lint-no-duplicate-headings-in-section';
import remarkLintOrderedListMarkerValue from 'remark-lint-ordered-list-marker-value';
import remarkPresetLintConsistent from 'remark-preset-lint-consistent';
import remarkPresetLintMarkdownStyleGuide from 'remark-preset-lint-markdown-style-guide';
import remarkPresetLintRecommended from 'remark-preset-lint-recommended';
import remarkPresetPrettier from 'remark-preset-prettier';
import remarkValidateLinks from 'remark-validate-links';
import type { Preset } from 'unified';
import unifiedConsistency from 'unified-consistency';
import unifiedPrettier from 'unified-prettier';

const findGitRoot = (startDir: string): string | undefined => {
	let current = resolve(startDir);
	for (;;) {
		if (existsSync(join(current, '.git'))) {
			return current;
		}
		const parent = dirname(current);
		if (parent === current) {
			return undefined;
		}
		current = parent;
	}
};

const hasGitOriginRemote = (dir: string, cache: Map<string, boolean>): boolean => {
	const gitRoot = findGitRoot(dir);
	if (!gitRoot) {
		return false;
	}
	const cached = cache.get(gitRoot);
	if (cached !== undefined) {
		return cached;
	}
	let hasOrigin: boolean;
	try {
		const output = execFileSync('git', ['remote', 'get-url', 'origin'], {
			cwd: gitRoot,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
		});
		hasOrigin = output.trim().length > 0;
	} catch {
		hasOrigin = false;
	}
	cache.set(gitRoot, hasOrigin);
	return hasOrigin;
};

export const remarkValidateLinksSafe: typeof remarkValidateLinks = (options, fileSet) => {
	const gitOriginCache = new Map<string, boolean>();
	const withAutoRepo = remarkValidateLinks(options, fileSet);
	const withoutRepo = remarkValidateLinks({ ...options, repository: false }, fileSet);

	return async (tree, file): Promise<void> => {
		const base = file.path ? dirname(resolve(file.cwd, file.path)) : file.cwd;
		const repository = options?.repository;
		const shouldSkipAutoRepo =
			(repository === undefined || repository === null) &&
			!hasGitOriginRemote(base, gitOriginCache);
		const transformer = shouldSkipAutoRepo ? withoutRepo : withAutoRepo;
		await transformer(tree, file);
	};
};

/**
 * Peek
 *
 * ```js
 * remarkLint,
 * remarkGfm,
 * remarkValidateLinksSafe,
 * remarkPresetLintRecommended,
 * remarkPresetLintConsistent,
 * remarkPresetLintMarkdownStyleGuide,
 * remarkPresetPrettier,
 * [remarkLintListItemSpacing, false],
 * [remarkLintNoDuplicateHeadings, false],
 * [remarkLintListItemIndent, false], // Conflicts with prettier
 * [remarkLintOrderedListMarkerValue, 'ordered'],
 * remarkLintNoDuplicateHeadingsInSection,
 * unifiedPrettier,
 * unifiedConsistency,
 * ```
 */
export default {
	settings: { bullet: '-', quote: "'", tightDefinitions: true },
	plugins: [
		remarkLint,
		remarkGfm,
		remarkValidateLinksSafe,
		remarkPresetLintRecommended,
		remarkPresetLintConsistent,
		remarkPresetLintMarkdownStyleGuide,
		remarkPresetPrettier,
		[remarkLintListItemSpacing, false],
		[remarkLintNoDuplicateHeadings, false],
		[remarkLintListItemIndent, false],
		[remarkLintOrderedListMarkerValue, 'ordered'],
		remarkLintNoDuplicateHeadingsInSection,
		unifiedPrettier,
		unifiedConsistency,
	],
} as Preset;
