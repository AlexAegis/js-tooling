import { createMockLogger } from '@alexaegis/logging/mocks';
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
});
