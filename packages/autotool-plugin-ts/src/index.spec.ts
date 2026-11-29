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
import { describe, expect, it, vi } from 'vitest';
import * as library from './index.js';

describe('autotool-plugin-ts', () => {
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

	it('should not duplicate @alexaegis/ts in root devDependencies', async () => {
		const plugin = (await (library.default as AutotoolPluginFactory)(
			defaultOptions,
		)) as AutotoolPluginObject;
		const rootTsDeps = (
			plugin.elements as unknown as {
				packageKind?: string;
				data?: { devDependencies?: Record<string, string> };
			}[]
		).filter(
			(element) =>
				element.packageKind === 'root' &&
				element.data?.devDependencies?.['@alexaegis/ts'] !== undefined,
		);

		expect(rootTsDeps).toHaveLength(1);
	});

	it.each([
		[{ archetype: { language: 'ts', platform: 'node', kind: 'lib' } }, true, 'node'],
		[{ archetype: { language: 'ts', platform: 'web', kind: 'lib' } }, false, 'web'],
		[
			{ archetype: { language: 'ts', platform: 'web', framework: 'svelte', kind: 'lib' } },
			false,
			undefined,
		],
		[
			{ archetype: { language: 'ts', platform: 'web', framework: 'sveltekit', kind: 'app' } },
			true,
			undefined,
		],
		[{ archetype: { language: 'ts', framework: 'react', kind: 'lib' } }, false, 'node'],
		[{ archetype: { language: 'ts' } }, false, 'node'],
	])(
		'matches @types/node and tsconfig flavour for %j',
		async (targetPackageJson, expectsTypesNode, expectedTsconfigFlavour) => {
			const plugin = (await (library.default as AutotoolPluginFactory)(
				defaultOptions,
			)) as AutotoolPluginObject;
			const elements = plugin.elements as unknown as {
				executor: string;
				packageKind?: string;
				targetFile?: string;
				packageJsonFilter?: JsonMatcherFrom<PackageJson>;
				templateVariables?: { flavour?: string };
				data?: { devDependencies?: Record<string, string> };
			}[];

			const typesNodeElements = elements.filter(
				(element) =>
					element.packageKind === 'regular' &&
					element.data?.devDependencies?.['@types/node'] !== undefined &&
					(element.packageJsonFilter === undefined ||
						match(targetPackageJson, element.packageJsonFilter)),
			);
			expect(typesNodeElements.length > 0).toBe(expectsTypesNode);

			const tsconfigElements = elements.filter(
				(element) =>
					element.executor === 'fileCopy' &&
					element.packageKind === 'regular' &&
					element.targetFile === 'tsconfig.json' &&
					(element.packageJsonFilter === undefined ||
						match(targetPackageJson, element.packageJsonFilter)),
			);
			if (expectedTsconfigFlavour === undefined) {
				expect(tsconfigElements).toHaveLength(0);
			} else {
				expect(tsconfigElements).toHaveLength(1);
				expect(tsconfigElements[0]?.templateVariables?.flavour).toBe(
					expectedTsconfigFlavour,
				);
			}
		},
	);
});
