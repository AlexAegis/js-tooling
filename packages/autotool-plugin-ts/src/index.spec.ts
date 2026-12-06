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

	describe('archetype selection', () => {
		interface PackageElement {
			packageKind?: string;
			targetFile?: string;
			packageJsonFilter?: JsonMatcherFrom<PackageJson>;
			templateVariables?: { flavour?: string };
			data?: { devDependencies?: Record<string, string> };
		}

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

		it.each<[PackageArchetype | undefined, string | undefined, boolean]>([
			[undefined, undefined, false],
			[{ platform: 'web', language: 'ts' }, 'web', false],
			[{ platform: 'web', framework: 'vue', language: 'ts' }, 'web', false],
			[{ platform: 'node', language: 'ts' }, 'node', false],
			[{ language: 'ts' }, 'node', false],
			[{ platform: 'web', framework: 'svelte', language: 'ts' }, undefined, false],
			[{ platform: 'web', framework: 'sveltekit', language: 'ts' }, undefined, false],
			[{ platform: 'web', framework: 'react', language: 'ts' }, 'react', true],
			[{ platform: 'web', framework: 'remotion', language: 'ts' }, 'react', true],
			[{ platform: 'node', framework: 'react', language: 'ts' }, 'node', false],
			[{ platform: 'web', framework: 'react', language: 'js' }, 'web', false],
		])(
			'should give the archetype %j the tsconfig flavour %s and @types/react: %s',
			async (archetype, expectedFlavour, expectedTypesReact) => {
				const packageJson: PackageJson = archetype === undefined ? {} : { archetype };

				const tsconfigElements = await regularElementsMatching(
					packageJson,
					(element) => element.targetFile === 'tsconfig.json',
				);
				const typesReactElements = await regularElementsMatching(
					packageJson,
					(element) => element.data?.devDependencies?.['@types/react'] !== undefined,
				);

				expect(
					tsconfigElements.map((element) => element.templateVariables?.flavour),
				).toEqual(expectedFlavour === undefined ? [] : [expectedFlavour]);
				expect(typesReactElements).toHaveLength(expectedTypesReact ? 1 : 0);
			},
		);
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
