import { createMockLogger } from '@alexaegis/logging/mocks';
import { match, type JsonMatcherFrom } from '@alexaegis/match';
import type { PackageJson } from '@alexaegis/workspace-tools';
import type {
	AutotoolPluginFactory,
	AutotoolPluginObject,
	NormalizedAutotoolPluginOptions,
	PackageManager,
	WorkspacePackage,
} from 'autotool-plugin';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import rootPackageJson from '../../../package.json' with { type: 'json' };
import * as library from './index.js';

const getRepositoryElementUrl = async (
	options: NormalizedAutotoolPluginOptions,
): Promise<string | undefined> => {
	const plugin = (await (library.default as AutotoolPluginFactory)(
		options,
	)) as AutotoolPluginObject;
	const elements = plugin.elements as unknown as {
		data?: { repository?: { url?: string } };
	}[];
	return elements.find((element) => element.data?.repository !== undefined)?.data?.repository
		?.url;
};

const withTempGitRepo = async (
	remoteUrl: string | undefined,
	fn: (dir: string) => Promise<void>,
): Promise<void> => {
	const dir = mkdtempSync(join(tmpdir(), 'autotool-ws-origin-'));
	const savedGitEnv: Record<string, string | undefined> = {
		GIT_DIR: process.env['GIT_DIR'],
		GIT_WORK_TREE: process.env['GIT_WORK_TREE'],
		GIT_INDEX_FILE: process.env['GIT_INDEX_FILE'],
	};
	delete process.env['GIT_DIR'];
	delete process.env['GIT_WORK_TREE'];
	delete process.env['GIT_INDEX_FILE'];
	try {
		execFileSync('git', ['init', '-q'], { cwd: dir });
		if (remoteUrl !== undefined) {
			execFileSync('git', ['remote', 'add', 'origin', remoteUrl], { cwd: dir });
		}
		await fn(dir);
	} finally {
		for (const [key, value] of Object.entries(savedGitEnv)) {
			if (value === undefined) {
				// eslint-disable-next-line @typescript-eslint/no-dynamic-delete
				delete process.env[key];
			} else {
				process.env[key] = value;
			}
		}
		rmSync(dir, { recursive: true, force: true });
	}
};

describe('autotool-plugin-workspace', () => {
	const rootWorkspacePackage: WorkspacePackage = {
		workspacePackagePatterns: [],
		packageJson: {},
		packageJsonPath: '/project/package.json',
		packageKind: 'root',
		packagePath: '/project',
		packagePathFromRootPackage: '.',
	};

	const { logger } = createMockLogger(vi);

	const packageManager: PackageManager = {
		installCommand: 'pnpm i',
		name: 'pnpm',
	};

	const defaultOptions: NormalizedAutotoolPluginOptions = {
		cwd: '/projects/foo',
		dry: true,
		force: false,
		logger,
		rootWorkspacePackage,
		allWorkspacePackages: [rootWorkspacePackage],
		packageManager,
	};

	it('should be defined', () => {
		expect(library).toBeDefined();
	});

	it('should define a plugin by default', async () => {
		expect(library.default).toBeDefined();

		const plugin = await (library.default as AutotoolPluginFactory)(defaultOptions);

		expect(plugin).toBeDefined();
	});

	it('should list the same workspace globs as the pnpm-workspace.yaml template', async () => {
		const plugin = (await (library.default as AutotoolPluginFactory)(
			defaultOptions,
		)) as AutotoolPluginObject;
		const elements = plugin.elements as unknown as { data?: { workspaces?: string[] } }[];
		const workspaces = elements.flatMap((element) => element.data?.workspaces ?? []);

		const template = readFileSync(
			join(import.meta.dirname, '..', 'static', 'pnpm-workspace.yaml'),
			'utf8',
		);
		const packages = /^packages:\n((?: {2}- .+\n)+)/m
			.exec(template)?.[1]
			?.split('\n')
			.filter((line) => line.length > 0)
			.map((line) => line.replace(/^ {2}- /, ''));

		expect(workspaces.length).toBeGreaterThan(0);
		expect(new Set(workspaces)).toEqual(new Set(packages));
	});

	it.each([
		[{ archetype: { platform: 'node', kind: 'lib' } }, true],
		[{ archetype: { kind: 'lib' } }, true],
		[{}, true],
		[{ archetype: { platform: 'web', kind: 'lib' } }, false],
		[{ archetype: { platform: 'web', framework: 'svelte', kind: 'lib' } }, false],
		[{ archetype: { platform: 'web', framework: 'sveltekit', kind: 'app' } }, false],
	])('should write engines.node into %j: %s', async (targetPackageJson, expected) => {
		const plugin = (await (library.default as AutotoolPluginFactory)(
			defaultOptions,
		)) as AutotoolPluginObject;
		const engineElements = (
			plugin.elements as unknown as {
				packageKind?: string;
				packageJsonFilter?: JsonMatcherFrom<PackageJson>;
				data?: { engines?: { node?: string } };
			}[]
		).filter((element) => element.packageKind !== 'root' && element.data?.engines?.node);

		const filter = engineElements[0]?.packageJsonFilter;

		expect(engineElements).toHaveLength(1);
		expect(filter === undefined || match(targetPackageJson, filter)).toBe(expected);
	});

	it('should keep the @types/node override on the major of engines.node', async () => {
		const plugin = (await (library.default as AutotoolPluginFactory)(
			defaultOptions,
		)) as AutotoolPluginObject;
		const elements = plugin.elements as unknown as { data?: { engines?: { node?: string } } }[];
		const engineMajors = elements
			.map((element) => element.data?.engines?.node)
			.filter((range) => range !== undefined)
			.map((range) => /^>=(\d+)\./.exec(range)?.[1]);

		const template = readFileSync(
			join(import.meta.dirname, '..', 'static', 'pnpm-workspace.yaml'),
			'utf8',
		);
		const overrideMajor = /^ {2}'@types\/node': \^(\d+)\./m.exec(template)?.[1];

		expect(overrideMajor).toBeDefined();
		expect(engineMajors.length).toBeGreaterThan(0);
		expect(new Set(engineMajors)).toEqual(new Set([overrideMajor]));
	});

	describe('packageManager', () => {
		const templatePackageManager = rootPackageJson.packageManager;
		const templateVersion = templatePackageManager.replace('pnpm@', '');
		const [templateMajor] = templateVersion.split('.', 1);

		const getPackageManager = async (declared: string | undefined): Promise<unknown> => {
			const plugin = (await (library.default as AutotoolPluginFactory)({
				...defaultOptions,
				rootWorkspacePackage: {
					...rootWorkspacePackage,
					packageJson: { packageManager: declared } as PackageJson,
				},
			})) as AutotoolPluginObject;
			const elements = plugin.elements as unknown as {
				data?: { packageManager?: string };
			}[];
			return elements.find((element) => element.data?.packageManager !== undefined)?.data
				?.packageManager;
		};

		it.each([
			`pnpm@${Number(templateMajor) + 1}.0.0`,
			`pnpm@${templateMajor}.999.0`,
			`pnpm@${templateMajor}.999.0+sha512.0123abcd`,
			`pnpm@${templateVersion}+sha512.0123abcd`,
		])('should keep the same or newer version %s', async (declared) => {
			expect(await getPackageManager(declared)).toBe(declared);
		});

		it.each([
			undefined,
			'',
			'pnpm',
			'pnpm@latest',
			'pnpm@9.1.2',
			`pnpm@${templateVersion}-rc.1`,
			'yarn@999.0.0',
			'npm@999.0.0',
		])('should replace %j with the version of the template', async (declared) => {
			expect(await getPackageManager(declared)).toBe(templatePackageManager);
		});
	});

	describe('normalizeGitOriginUrl', () => {
		it.each([
			[
				'https://ghp_secretToken@github.com/owner/repo.git',
				'git+https://github.com/owner/repo.git',
			],
			['https://user:pass@github.com/owner/repo', 'git+https://github.com/owner/repo.git'],
			[
				'git+https://token@github.com/owner/repo.git',
				'git+https://github.com/owner/repo.git',
			],
			[
				'https://github.com/owner/repo.git?token=abc#frag',
				'git+https://github.com/owner/repo.git',
			],
			['git@github.com:owner/repo.git', 'git+https://github.com/owner/repo.git'],
			['git@github.com:/owner/repo.git', 'git+https://github.com/owner/repo.git'],
			['git@github.com:owner/repo', 'git+https://github.com/owner/repo.git'],
			['ssh://git@github.com/owner/repo.git', 'git+https://github.com/owner/repo.git'],
			['ssh://git@github.com:2222/owner/repo.git', 'git+https://github.com/owner/repo.git'],
			['https://github.com/', undefined],
			['https://github.com///', undefined],
			['ssh://git@github.com//', undefined],
			['git@github.com:///', undefined],
			['/local/path/to/repo', undefined],
			['../relative/repo', undefined],
			['file:///local/path/to/repo', undefined],
			// eslint-disable-next-line unicorn/prefer-https -- verifies non-https URLs are rejected
			['http://github.com/owner/repo.git', undefined],
			['git://github.com/owner/repo.git', undefined],
			['', undefined],
		])('normalizes %j to %j', (input, expected) => {
			expect(library.normalizeGitOriginUrl(input)).toBe(expected);
		});
	});

	describe('repository url precedence and git fallback', () => {
		it('prefers root package.json repository.url over a fork git origin remote', async () => {
			await withTempGitRepo('https://github.com/contributor/fork-repo.git', async (dir) => {
				const rootPkg: WorkspacePackage = {
					...rootWorkspacePackage,
					packagePath: dir,
					packageJsonPath: join(dir, 'package.json'),
					packageJson: {
						repository: {
							type: 'git',
							url: 'git+https://github.com/upstream/canonical.git',
						},
					},
				};
				const url = await getRepositoryElementUrl({
					...defaultOptions,
					cwd: dir,
					rootWorkspacePackage: rootPkg,
					allWorkspacePackages: [rootPkg],
				});
				expect(url).toBe('git+https://github.com/upstream/canonical.git');
			});
		});

		it.each([
			['owner/repo', 'git+https://github.com/owner/repo.git'],
			['github:owner/repo', 'git+https://github.com/owner/repo.git'],
			['github:owner/repo.git', 'git+https://github.com/owner/repo.git'],
			['github:owner/repo#feature/branch', 'git+https://github.com/owner/repo.git'],
			['owner/repo#semver:^1', 'git+https://github.com/owner/repo.git'],
			['owner/repo#a\nb', 'git+https://github.com/owner/repo.git'],
			['owner/.github', 'git+https://github.com/owner/.github.git'],
			['gist:11081aaa281', 'git+https://gist.github.com/11081aaa281.git'],
			['gist:owner/11081AAA281.git', 'git+https://gist.github.com/11081AAA281.git'],
			['bitbucket:owner/repo', 'git+https://bitbucket.org/owner/repo.git'],
			['bitbucket:owner/.repo', 'git+https://bitbucket.org/owner/.repo.git'],
			['gitlab:group/subgroup/repo', 'git+https://gitlab.com/group/subgroup/repo.git'],
			['gitlab:group/.repo', 'git+https://gitlab.com/group/.repo.git'],
			['https://git.example.com/owner/repo', 'https://git.example.com/owner/repo'],
			['git@git.example.com:owner/repo.git', 'git@git.example.com:owner/repo.git'],
			['git.example.com/owner/repo', 'git.example.com/owner/repo'],
			['github.com/owner/repo', 'github.com/owner/repo'],
			['github.com/owner', 'github.com/owner'],
			['github:owner', 'github:owner'],
			['github:owner/.', 'github:owner/.'],
			['bitbucket:owner/.', 'bitbucket:owner/.'],
			['gitlab:../owner/repo', 'gitlab:../owner/repo'],
			['gitlab:group/repo/..', 'gitlab:group/repo/..'],
			['GIST:11081aaa281', 'GIST:11081aaa281'],
			['~/owner/repo', '~/owner/repo'],
			['unknown:owner/repo', 'unknown:owner/repo'],
			['../owner/repo', '../owner/repo'],
		])('resolves the root repository %j to %j', async (repository, expected) => {
			const urls = await Promise.all(
				[repository, { type: 'git', url: repository }].map((rootRepository) =>
					getRepositoryElementUrl({
						...defaultOptions,
						rootWorkspacePackage: {
							...rootWorkspacePackage,
							packageJson: { repository: rootRepository },
						},
					}),
				),
			);
			expect(urls).toEqual([expected, expected]);
		});

		it('falls back to sanitized git origin when root package.json omits repository', async () => {
			await withTempGitRepo('https://ghp_secret@github.com/owner/repo.git', async (dir) => {
				const rootPkg: WorkspacePackage = {
					...rootWorkspacePackage,
					packagePath: dir,
					packageJsonPath: join(dir, 'package.json'),
					packageJson: {},
				};
				const url = await getRepositoryElementUrl({
					...defaultOptions,
					cwd: dir,
					rootWorkspacePackage: rootPkg,
					allWorkspacePackages: [rootPkg],
				});
				expect(url).toBe('git+https://github.com/owner/repo.git');
			});
		});

		it('omits repository metadata when origin is a local path or missing', async () => {
			await withTempGitRepo('/tmp/local-bare-repo', async (dir) => {
				const rootPkg: WorkspacePackage = {
					...rootWorkspacePackage,
					packagePath: dir,
					packageJsonPath: join(dir, 'package.json'),
					packageJson: {},
				};
				const url = await getRepositoryElementUrl({
					...defaultOptions,
					cwd: dir,
					rootWorkspacePackage: rootPkg,
					allWorkspacePackages: [rootPkg],
				});
				expect(url).toBeUndefined();
			});

			await withTempGitRepo(undefined, async (dir) => {
				const rootPkg: WorkspacePackage = {
					...rootWorkspacePackage,
					packagePath: dir,
					packageJsonPath: join(dir, 'package.json'),
					packageJson: {},
				};
				const url = await getRepositoryElementUrl({
					...defaultOptions,
					cwd: dir,
					rootWorkspacePackage: rootPkg,
					allWorkspacePackages: [rootPkg],
				});
				expect(url).toBeUndefined();
			});
		});
	});
});
