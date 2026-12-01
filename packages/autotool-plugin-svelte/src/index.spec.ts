import { createMockLogger } from '@alexaegis/logging/mocks';
import type {
	AutotoolPluginFactory,
	AutotoolPluginObject,
	NormalizedAutotoolPluginOptions,
	PackageManager,
	WorkspacePackage,
} from 'autotool-plugin';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import * as library from './index.js';

describe('autotool-plugin-svelte', () => {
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

	it('should add the root lint:svelte script to every workspace, also one without svelte packages', async () => {
		const pluginObjects = (await (library.plugin as AutotoolPluginFactory)(
			defaultOptions,
		)) as AutotoolPluginObject[];
		const rootScriptElements = pluginObjects.flatMap((pluginObject) =>
			(
				(pluginObject.elements ?? []) as unknown as {
					packageKind?: string;
					packageJsonFilter?: unknown;
					data?: { scripts?: Record<string, string> };
				}[]
			)
				.filter(
					(element) =>
						element.packageKind === 'root' &&
						element.data?.scripts?.['lint:svelte'] !== undefined,
				)
				.map((element) => ({
					pluginKind: pluginObject.packageKind ?? 'all',
					pluginFilter: pluginObject.packageJsonFilter,
					elementFilter: element.packageJsonFilter,
				})),
		);

		expect(rootScriptElements).toEqual([
			{ pluginKind: 'all', pluginFilter: undefined, elementFilter: undefined },
		]);
	});

	it.each([
		[undefined, false],
		[{ platform: 'node', language: 'ts', kind: 'lib' }, false],
		[{ platform: 'web', framework: 'react', language: 'ts', kind: 'app' }, false],
		[{ platform: 'web', framework: 'svelte', language: 'ts', kind: 'lib' }, true],
		[{ platform: 'web', framework: 'sveltekit', language: 'ts', kind: 'app' }, true],
	])(
		'should add the root svelte-check devDependency next to a package with the archetype %j: %s',
		async (archetype, expected) => {
			const workspacePackage: WorkspacePackage = {
				packageJson: archetype === undefined ? {} : { archetype },
				packageJsonPath: '/project/packages/a/package.json',
				packageKind: 'regular',
				packagePath: '/project/packages/a',
				packagePathFromRootPackage: 'packages/a',
			};
			const pluginObjects = (await (library.plugin as AutotoolPluginFactory)({
				...defaultOptions,
				allWorkspacePackages: [rootWorkspacePackage, workspacePackage],
			})) as AutotoolPluginObject[];
			const rootCheckElements = pluginObjects.flatMap((pluginObject) =>
				(
					(pluginObject.elements ?? []) as unknown as {
						packageKind?: string;
						packageJsonFilter?: unknown;
						data?: { devDependencies?: Record<string, string> };
					}[]
				)
					.filter(
						(element) =>
							element.packageKind === 'root' &&
							element.data?.devDependencies?.['svelte-check'] !== undefined,
					)
					.map((element) => ({
						pluginName: pluginObject.name,
						pluginKind: pluginObject.packageKind ?? 'all',
						pluginFilter: pluginObject.packageJsonFilter,
						elementFilter: element.packageJsonFilter,
					})),
			);

			expect(rootCheckElements).toEqual(
				expected
					? [
							{
								pluginName: '@alexaegis/autotool-plugin-svelte-workspace-check',
								pluginKind: 'all',
								pluginFilter: undefined,
								elementFilter: undefined,
							},
						]
					: [],
			);
		},
	);

	it('should remove svelte.config.js from sveltekit apps instead of copying one', () => {
		const svelteConfigExecutors = (library.svelteKitAppSetupPlugin.elements ?? [])
			.filter(
				(element) => 'targetFile' in element && element.targetFile === 'svelte.config.js',
			)
			.map((element) => element.executor);

		expect(svelteConfigExecutors).toEqual(['fileRemove']);
	});

	it('should assign unique names to every returned sub-plugin', async () => {
		const sveltePackage: WorkspacePackage = {
			packageJson: { archetype: { platform: 'web', framework: 'sveltekit', kind: 'app' } },
			packageJsonPath: '/project/apps/web/package.json',
			packageKind: 'regular',
			packagePath: '/project/apps/web',
			packagePathFromRootPackage: 'apps/web',
		};
		const pluginObjects = (await (library.plugin as AutotoolPluginFactory)({
			...defaultOptions,
			allWorkspacePackages: [rootWorkspacePackage, sveltePackage],
		})) as AutotoolPluginObject[];

		const names = pluginObjects.map((pluginObject) => pluginObject.name);
		expect(new Set(names).size).toBe(names.length);
	});

	it('should add @tailwindcss/vite to sveltekit apps and @sveltejs/kit to all sveltekit packages', () => {
		const appElements = (library.svelteKitAppSetupPlugin.elements ?? []) as unknown as {
			data?: { devDependencies?: Record<string, string> };
		}[];
		expect(
			appElements.some((element) => element.data?.devDependencies?.['@tailwindcss/vite']),
		).toBe(true);

		const kitCommonElements = (library.svelteKitCommonSetupPlugin.elements ??
			[]) as unknown as {
			data?: { devDependencies?: Record<string, string> };
		}[];
		expect(
			kitCommonElements.some((element) => element.data?.devDependencies?.['@sveltejs/kit']),
		).toBe(true);
	});

	it('should define the build script on svelte libraries and avoid conflicting app start scripts', () => {
		const libElements = (library.svelteLibrarySetupPlugin.elements ?? []) as unknown as {
			data?: { scripts?: Record<string, string> };
		}[];
		const libScripts = libElements.find((element) => element.data?.scripts)?.data?.scripts;
		expect(libScripts?.['build']).toBe(
			'turbo run build-lib_ --concurrency 16 --filter ${packageName}',
		);
		expect(libScripts?.['build-lib_']).toBe('svelte-package --input src');

		const appCommonElements = (library.svelteAppCommonSetupPlugin.elements ??
			[]) as unknown as {
			data?: { scripts?: Record<string, string> };
		}[];
		expect(
			appCommonElements.some((element) => element.data?.scripts?.['start'] !== undefined),
		).toBe(false);
	});

	it('should use dynamic root allow path and omit .svelte-kit entries in non-kit tsconfig', () => {
		const viteTemplate = readFileSync(
			join(import.meta.dirname, '..', 'static', 'vite-sveltekit-app.config.ts'),
			'utf8',
		);
		expect(viteTemplate).toContain("allow: ['${relativePathFromPackageToRoot}']");
		expect(viteTemplate).not.toContain("allow: ['../..']");

		const svelteTsconfig = readFileSync(
			join(import.meta.dirname, '..', 'static', 'package-svelte-tsconfig.json'),
			'utf8',
		);
		expect(svelteTsconfig).not.toContain('.svelte-kit');
	});
});
