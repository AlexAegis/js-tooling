import type { PackageArchetype, PackageJson } from '@alexaegis/workspace-tools';
import type {
	AutotoolPlugin,
	AutotoolPluginObject,
	NormalizedAutotoolPluginOptions,
} from 'autotool-plugin';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import rootPackageJson from '../../../package.json' with { type: 'json' };
import packageJson from '../package.json' with { type: 'json' };
import { keepExistingYamlKeys } from './keep-existing-yaml-keys.transformer.js';
import { keepNewerPackageManager } from './keep-newer-package-manager.function.js';

const PNPM_WORKSPACE_FILE_NAME = 'pnpm-workspace.yaml';

// keep the @types/node major (every package.json, static/pnpm-workspace.yaml) and the CI
// node-version of autotool-plugin-github on the major of this range
const ENGINES_NODE_RANGE = '>=24.0.0';

export const normalizeGitOriginUrl = (raw: string): string | undefined => {
	const trimmed = raw.trim();
	if (!trimmed) {
		return undefined;
	}

	let candidate = trimmed.startsWith('git+') ? trimmed.slice(4) : trimmed;

	const scpMatch = /^[^/@:\s]+@([^/@:\s]+):\/?(\S.*)$/.exec(candidate);
	if (scpMatch && !candidate.includes('://')) {
		const [, host, repoPath] = scpMatch;
		candidate = `https://${host}/${repoPath}`;
	} else if (candidate.startsWith('ssh://')) {
		let sshUrl: URL;
		try {
			sshUrl = new URL(candidate);
		} catch {
			return undefined;
		}
		if (!sshUrl.hostname) {
			return undefined;
		}
		candidate = `https://${sshUrl.hostname}${sshUrl.pathname}`;
	}

	let parsed: URL;
	try {
		parsed = new URL(candidate);
	} catch {
		return undefined;
	}

	const trimmedPathname = parsed.pathname.replace(/\/+$/, '');
	if (!trimmedPathname || parsed.protocol !== 'https:' || !parsed.hostname) {
		return undefined;
	}

	parsed.username = '';
	parsed.password = '';
	parsed.search = '';
	parsed.hash = '';

	const href = parsed.href.replace(/\/+$/, '');
	const withGitSuffix = href.endsWith('.git') ? href : `${href}.git`;
	return `git+${withGitSuffix}`;
};

const REPOSITORY_SHORTHANDS = [
	{ host: 'github.com', pattern: /^(?:github:)?([\w-]+\/\.*[\w-][\w.-]*)$/ },
	{ host: 'gist.github.com', pattern: /^gist:(?:[\w-]+\/)?([\dA-Fa-f]+(?:\.git)?)$/ },
	{ host: 'bitbucket.org', pattern: /^bitbucket:([\w-]+\/\.*[\w-][\w.-]*)$/ },
	{ host: 'gitlab.com', pattern: /^gitlab:(\.*[\w-][\w.-]*(?:\/\.*[\w-][\w.-]*)+)$/ },
];

const expandRepositoryShorthand = (repository: string): string => {
	const [shorthand = repository] = repository.split('#', 1);
	for (const { host, pattern } of REPOSITORY_SHORTHANDS) {
		const repositoryPath = pattern.exec(shorthand)?.[1];
		if (repositoryPath) {
			return normalizeGitOriginUrl(`https://${host}/${repositoryPath}`) ?? repository;
		}
	}

	return repository;
};

/**
 * Resolves the repository url from the git `origin` remote of the workspace it's
 * running in, normalized to the `git+https://host/owner/repo.git` form npm
 * expects. Returns undefined when there's no git repository, no `origin`
 * remote, or the remote is not a valid HTTPS/SSH git URL.
 */
const resolveRepositoryUrlFromGitOrigin = (cwd: string): string | undefined => {
	const env = { ...process.env };
	delete env['GIT_DIR'];
	delete env['GIT_WORK_TREE'];
	delete env['GIT_INDEX_FILE'];

	let raw: string;
	try {
		raw = execFileSync('git', ['remote', 'get-url', 'origin'], {
			cwd,
			env,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
		}).trim();
	} catch {
		return undefined;
	}

	return normalizeGitOriginUrl(raw);
};

export const plugin: AutotoolPlugin = (
	options: NormalizedAutotoolPluginOptions,
): AutotoolPluginObject => {
	const rootRepository = options.rootWorkspacePackage.packageJson.repository as
		string | { type?: string; url?: string } | undefined;
	const rawRootRepositoryUrl = (
		typeof rootRepository === 'string' ? rootRepository : rootRepository?.url
	)?.trim();
	const rootRepositoryUrlFromPackageJson = rawRootRepositoryUrl
		? expandRepositoryShorthand(rawRootRepositoryUrl)
		: undefined;
	const rootRepositoryUrl =
		rootRepositoryUrlFromPackageJson ??
		resolveRepositoryUrlFromGitOrigin(options.rootWorkspacePackage.packagePath);

	return {
		name: packageJson.name,
		elements: [
			{
				description: 'pnpm workspace preferences',
				executor: 'fileCopy',
				packageKind: 'root',
				sourcePluginPackageName: packageJson.name,
				sourceFile: join('static', PNPM_WORKSPACE_FILE_NAME),
				targetFile: PNPM_WORKSPACE_FILE_NAME,
				transformers: [
					keepExistingYamlKeys(
						join(options.rootWorkspacePackage.packagePath, PNPM_WORKSPACE_FILE_NAME),
						options.logger,
					),
				],
			},
			{
				description: 'package.json sort preferences',
				executor: 'fileCopy',
				packageKind: 'root',
				sourcePluginPackageName: packageJson.name,
				sourceFile: join('static', 'package.sort.json'),
				targetFile: join('.config', 'package.sort.json'),
			},
			{
				description: 'workspace engine preferences for node',
				executor: 'packageJson',
				packageKind: 'root',
				data: {
					config: {
						'engine-strict': true,
					},
					engines: {
						node: ENGINES_NODE_RANGE,
						npm: undefined,
						pnpm: '>=9',
					},
					packageManager: keepNewerPackageManager(
						rootPackageJson.packageManager as NonNullable<
							PackageJson['packageManager']
						>,
						options.rootWorkspacePackage.packageJson.packageManager,
					),
					// typedoc reads only this field
					// pnpm warns when it differs from pnpm-workspace.yaml
					workspaces: ['apps/*', 'examples/*', 'fixtures/*', 'libs/*', 'packages/*'],
				},
			},
			{
				description: 'workspace scripts and all autotool plugins as devDependencies',
				executor: 'packageJson',
				packageKind: 'root',
				data: {
					scripts: {
						nuke: 'nuke',
					},
					devDependencies: {
						'@alexaegis/nuke': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-commitlint': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-depcheck': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-editorconfig': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-eslint': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-git': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-github': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-husky': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-ncu': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-prettier': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-publint': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-remark': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-standard-version': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-stylelint': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-svelte': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-ts': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-turbo': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-typedoc': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-vite': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-vitepress': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-vitest': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-vscode': `^${packageJson.version}`, // versioned together
						'@alexaegis/autotool-plugin-workspace': `^${packageJson.version}`, // versioned together
					},
				},
			},
			{
				description: 'use esm',
				executor: 'packageJson',
				data: {
					type: 'module',
				},
			},
			...(rootRepositoryUrl
				? [
						{
							description: 'repository metadata for trusted publishing',
							executor: 'packageJson' as const,
							data: {
								repository: {
									type: 'git',
									url: rootRepositoryUrl,
								},
							},
						},
					]
				: []),
			{
				description: 'engines.node minimum on every package that does not run in a browser',
				executor: 'packageJson',
				packageJsonFilter: {
					archetype: (archetype: PackageArchetype | undefined) =>
						archetype?.platform !== 'web',
				},
				data: {
					engines: {
						node: ENGINES_NODE_RANGE,
					},
				},
			},
		],
	};
};

export default plugin;
