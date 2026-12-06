import { createMockLogger } from '@alexaegis/logging/mocks';
import { match, type JsonMatcherFrom } from '@alexaegis/match';
import type { PackageArchetype, PackageJson } from '@alexaegis/workspace-tools';
import type {
	AutotoolPluginFactory,
	AutotoolPluginObject,
	NormalizedAutotoolPluginOptions,
	PackageManager,
	WorkspacePackage,
} from 'autotool-plugin';
import { describe, expect, it, vi } from 'vitest';
import * as library from './index.js';

const matchesFilter = (target: unknown, filter: unknown): boolean => {
	if (filter === undefined) {
		return target === undefined || target === null;
	}
	if (typeof filter === 'function') {
		return Boolean((filter as (value: unknown) => boolean | undefined)(target));
	}
	if (typeof filter === 'string') {
		return typeof target === 'string' && new RegExp(filter).test(target);
	}
	if (filter instanceof RegExp) {
		return typeof target === 'string' && filter.test(target);
	}
	return typeof filter === 'object' && filter !== null
		? typeof target === 'object' &&
				target !== null &&
				Object.entries(filter as Record<string, unknown>).every(([key, value]) =>
					matchesFilter((target as Record<string, unknown>)[key], value),
				)
		: target === filter;
};

describe('autotool-plugin-eslint', () => {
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

	it('defines a root lint:es_ script scoped away from workspace folders', async () => {
		const plugin = (await (library.default as AutotoolPluginFactory)(
			defaultOptions,
		)) as AutotoolPluginObject;
		const rootScripts = (
			plugin.elements as unknown as {
				packageKind?: string;
				data?: { scripts?: Record<string, string> };
			}[]
		).find((element) => element.packageKind === 'root' && element.data?.scripts?.['lint:es_'])
			?.data?.scripts;

		expect(rootScripts?.['lint:es_']).toContain("--ignore-pattern 'packages/**'");
		expect(rootScripts?.['lint:es:fix_']).toContain("--ignore-pattern 'packages/**'");
	});

	it.each([
		[{ name: 'node-pkg', archetype: { platform: 'node', language: 'ts' } }, false],
		[{ name: 'web-pkg', archetype: { platform: 'web', language: 'ts' } }, false],
		[{ name: 'plain-pkg', archetype: { language: 'ts' } }, false],
		[
			{
				name: 'svelte-lib',
				archetype: { platform: 'web', framework: 'svelte', language: 'ts' },
			},
			true,
		],
		[
			{
				name: 'sveltekit-app',
				archetype: { platform: 'web', framework: 'sveltekit', language: 'ts' },
			},
			true,
		],
	])('selects svelte eslint config and dep for %j: %s', async (pkgJson, expectsSvelte) => {
		const plugin = (await (library.default as AutotoolPluginFactory)(
			defaultOptions,
		)) as AutotoolPluginObject;
		const elements = plugin.elements as unknown as {
			executor: string;
			packageKind?: string;
			targetFile?: string;
			packageJsonFilter?: unknown;
			templateVariables?: { imports?: string };
			data?: { devDependencies?: Record<string, string> };
		}[];

		const matchingConfigs = elements.filter(
			(element) =>
				element.executor === 'fileCopy' &&
				element.packageKind === 'regular' &&
				element.targetFile === 'eslint.config.js' &&
				(element.packageJsonFilter === undefined ||
					matchesFilter(pkgJson, element.packageJsonFilter)),
		);
		expect(matchingConfigs).toHaveLength(1);
		expect(
			matchingConfigs[0]?.templateVariables?.imports?.includes(
				'@alexaegis/eslint-config-svelte',
			),
		).toBe(expectsSvelte);

		const matchingSvelteDeps = elements.filter(
			(element) =>
				element.packageKind === 'regular' &&
				element.data?.devDependencies?.['@alexaegis/eslint-config-svelte'] !== undefined &&
				(element.packageJsonFilter === undefined ||
					matchesFilter(pkgJson, element.packageJsonFilter)),
		);
		expect(matchingSvelteDeps.length > 0).toBe(expectsSvelte);
	});

	describe('archetype selection', () => {
		interface PackageElement {
			description?: string;
			packageKind?: string;
			targetFile?: string;
			packageJsonFilter?: JsonMatcherFrom<PackageJson>;
			data?: { devDependencies?: Record<string, string> };
			templateVariables?: { configs?: string; imports?: string };
		}

		const expectedConfigsByDescription: Record<string, string> = {
			'package eslint config (non svelte, non react)':
				'[...eslintConfigCore, ...eslintConfigVitest]',
			'package eslint config (svelte)':
				'[...eslintConfigCore, ...eslintConfigSvelte, ...eslintConfigVitest]',
			'package eslint config (react)':
				'[...eslintConfigCore, ...eslintConfigReact, ...eslintConfigVitest]',
		};

		const expectedImportsByDescription: Record<string, string> = {
			'package eslint config (non svelte, non react)': `import eslintConfigCore from '@alexaegis/eslint-config-core';
import eslintConfigVitest from "@alexaegis/eslint-config-vitest";`,
			'package eslint config (svelte)': `import eslintConfigCore from '@alexaegis/eslint-config-core';
import eslintConfigSvelte from "@alexaegis/eslint-config-svelte";
import eslintConfigVitest from "@alexaegis/eslint-config-vitest";`,
			'package eslint config (react)': `import eslintConfigCore from '@alexaegis/eslint-config-core';
import eslintConfigReact from "@alexaegis/eslint-config-react";
import eslintConfigVitest from "@alexaegis/eslint-config-vitest";`,
		};

		const regularElementsMatching = async (
			packageJson: PackageJson,
			isWanted: (element: PackageElement) => boolean,
		): Promise<PackageElement[]> => {
			const plugin = (await (library.default as AutotoolPluginFactory)(
				defaultOptions,
			)) as AutotoolPluginObject;
			return (plugin.elements as unknown as PackageElement[]).filter(
				(element) =>
					element.packageKind === 'regular' &&
					isWanted(element) &&
					(element.packageJsonFilter === undefined ||
						match(packageJson, element.packageJsonFilter)),
			);
		};

		it.each<[PackageArchetype | undefined, string[], boolean]>([
			[undefined, [], false],
			[
				{ platform: 'web', language: 'ts' },
				['package eslint config (non svelte, non react)'],
				false,
			],
			[
				{ platform: 'node', language: 'ts' },
				['package eslint config (non svelte, non react)'],
				false,
			],
			[
				{ platform: 'web', framework: 'svelte', language: 'ts' },
				['package eslint config (svelte)'],
				false,
			],
			[
				{ platform: 'web', framework: 'sveltekit', language: 'ts' },
				['package eslint config (svelte)'],
				false,
			],
			[
				{ platform: 'web', framework: 'react', language: 'ts' },
				['package eslint config (react)'],
				true,
			],
			[
				{ platform: 'web', framework: 'remotion', language: 'ts' },
				['package eslint config (react)'],
				true,
			],
			[
				{ platform: 'node', framework: 'react', language: 'ts' },
				['package eslint config (non svelte, non react)'],
				false,
			],
			[
				{ platform: 'web', framework: 'react', language: 'js' },
				['package eslint config (non svelte, non react)'],
				false,
			],
		])(
			'should give the archetype %j the eslint config %j and eslint-config-react: %s',
			async (archetype, expectedConfigs, expectedReactDependency) => {
				const packageJson: PackageJson =
					archetype === undefined ? { name: 'example' } : { name: 'example', archetype };

				const configElements = await regularElementsMatching(
					packageJson,
					(element) => element.targetFile === 'eslint.config.js',
				);
				const reactDependencyElements = await regularElementsMatching(
					packageJson,
					(element) =>
						element.data?.devDependencies?.['@alexaegis/eslint-config-react'] !==
						undefined,
				);

				expect(configElements.map((element) => element.description)).toEqual(
					expectedConfigs,
				);
				expect(configElements.map((element) => element.templateVariables?.configs)).toEqual(
					expectedConfigs.map((description) => expectedConfigsByDescription[description]),
				);
				expect(configElements.map((element) => element.templateVariables?.imports)).toEqual(
					expectedConfigs.map((description) => expectedImportsByDescription[description]),
				);
				expect(reactDependencyElements).toHaveLength(expectedReactDependency ? 1 : 0);
			},
		);

		it.each<[string, PackageArchetype]>([
			['@alexaegis/vite', { platform: 'node', language: 'ts' }],
			['@alexaegis/vitest', { platform: 'node', language: 'ts' }],
			['@alexaegis/vite', { platform: 'web', framework: 'react', language: 'ts' }],
			['@alexaegis/vitest', { platform: 'web', framework: 'svelte', language: 'ts' }],
		])(
			'should give %s with archetype %j only the core eslint config and no layer or vitest dependencies',
			async (name, archetype) => {
				const packageJson: PackageJson = { name, archetype };

				const configElements = await regularElementsMatching(
					packageJson,
					(element) => element.targetFile === 'eslint.config.js',
				);
				const vitestDependencyElements = await regularElementsMatching(
					packageJson,
					(element) =>
						element.data?.devDependencies?.['@alexaegis/eslint-config-vitest'] !==
						undefined,
				);
				const reactDependencyElements = await regularElementsMatching(
					packageJson,
					(element) =>
						element.data?.devDependencies?.['@alexaegis/eslint-config-react'] !==
						undefined,
				);
				const svelteDependencyElements = await regularElementsMatching(
					packageJson,
					(element) =>
						element.data?.devDependencies?.['@alexaegis/eslint-config-svelte'] !==
						undefined,
				);

				expect(configElements).toHaveLength(1);
				expect(configElements[0]?.description).toBe(
					'package eslint config (For @alexaegis/vitest only)',
				);
				expect(configElements[0]?.templateVariables?.imports).toBe(
					"import eslintConfigCore from '@alexaegis/eslint-config-core';",
				);
				expect(configElements[0]?.templateVariables?.configs).toBe('[...eslintConfigCore]');
				expect(vitestDependencyElements).toHaveLength(0);
				expect(reactDependencyElements).toHaveLength(0);
				expect(svelteDependencyElements).toHaveLength(0);
			},
		);
	});
});
