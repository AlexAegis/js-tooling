import { contains, equal, not, or } from '@alexaegis/predicate';
import { isNotSvelteOrReact, isReactArchetype } from '@alexaegis/workspace-tools';
import {
	type AutotoolPlugin,
	type AutotoolPluginObject,
	type NormalizedAutotoolPluginOptions,
} from 'autotool-plugin';
import { join } from 'node:path';
import packageJson from '../package.json' with { type: 'json' };

const notCircularToolingPackage = not(or(equal('@alexaegis/vite'), equal('@alexaegis/vitest')));

export const plugin: AutotoolPlugin = (
	_options: NormalizedAutotoolPluginOptions,
): AutotoolPluginObject => {
	return {
		name: packageJson.name,
		elements: [
			{
				description: 'workspace eslint config',
				executor: 'fileCopy',
				packageKind: 'root',
				formatWithPrettier: true,
				targetFile: 'eslint.config.js',
				sourcePluginPackageName: packageJson.name,
				templateVariables: {
					imports: "import eslintConfigCore from '@alexaegis/eslint-config-core';",
					configs: '[...eslintConfigCore]',
				},
				sourceFile: join('static', 'eslint.config.js.txt'),
			},
			{
				description: 'delete the deprecated eslintignore files',
				executor: 'fileRemove',
				targetFile: '.eslintignore',
			},
			{
				description: 'delete the deprecated eslintrc files',
				executor: 'fileRemove',
				targetFile: '.eslintrc.cjs',
			},
			{
				description: 'package eslint config (non svelte, non react)',
				executor: 'fileCopy',
				packageKind: 'regular',
				formatWithPrettier: true,
				targetFile: 'eslint.config.js',
				packageJsonFilter: {
					name: notCircularToolingPackage,
					archetype: isNotSvelteOrReact,
				},
				sourcePluginPackageName: packageJson.name,
				templateVariables: {
					imports: `import eslintConfigCore from '@alexaegis/eslint-config-core';
import eslintConfigVitest from "@alexaegis/eslint-config-vitest";`,
					configs: '[...eslintConfigCore, ...eslintConfigVitest]',
				},
				sourceFile: join('static', 'eslint.config.js.txt'),
			},
			{
				description: 'package eslint config (svelte)',
				executor: 'fileCopy',
				packageKind: 'regular',
				formatWithPrettier: true,
				targetFile: 'eslint.config.js',
				packageJsonFilter: {
					name: notCircularToolingPackage,
					archetype: {
						framework: contains('svelte'),
					},
				},
				sourcePluginPackageName: packageJson.name,
				templateVariables: {
					imports: `import eslintConfigCore from '@alexaegis/eslint-config-core';
import eslintConfigSvelte from "@alexaegis/eslint-config-svelte";
import eslintConfigVitest from "@alexaegis/eslint-config-vitest";`,
					configs: '[...eslintConfigCore, ...eslintConfigSvelte, ...eslintConfigVitest]',
				},
				sourceFile: join('static', 'eslint.config.js.txt'),
			},
			{
				description: 'package eslint config (react)',
				executor: 'fileCopy',
				packageKind: 'regular',
				formatWithPrettier: true,
				targetFile: 'eslint.config.js',
				packageJsonFilter: {
					name: notCircularToolingPackage,
					archetype: isReactArchetype,
				},
				sourcePluginPackageName: packageJson.name,
				templateVariables: {
					imports: `import eslintConfigCore from '@alexaegis/eslint-config-core';
import eslintConfigReact from "@alexaegis/eslint-config-react";
import eslintConfigVitest from "@alexaegis/eslint-config-vitest";`,
					configs: '[...eslintConfigCore, ...eslintConfigReact, ...eslintConfigVitest]',
				},
				sourceFile: join('static', 'eslint.config.js.txt'),
			},
			{
				description: 'package eslint dependencies (vitest)',
				executor: 'packageJson',
				packageKind: 'regular',
				packageJsonFilter: {
					name: not(
						or(
							equal('@alexaegis/eslint-config-vitest'),
							equal('@alexaegis/vite'),
							equal('@alexaegis/vitest'),
						),
					),
				},
				data: {
					devDependencies: {
						'@alexaegis/eslint-config-vitest': `^${packageJson.version}`,
					},
				},
			},
			{
				description: 'package eslint dependencies (svelte)',
				executor: 'packageJson',
				packageKind: 'regular',
				packageJsonFilter: {
					name: notCircularToolingPackage,
					archetype: {
						framework: contains('svelte'),
					},
				},
				data: {
					devDependencies: {
						'@alexaegis/eslint-config-svelte': `^${packageJson.version}`, // Versioned together, it's fine
					},
				},
			},
			{
				description: 'package eslint dependencies (react)',
				executor: 'packageJson',
				packageKind: 'regular',
				packageJsonFilter: {
					name: notCircularToolingPackage,
					archetype: isReactArchetype,
				},
				data: {
					devDependencies: {
						'@alexaegis/eslint-config-react': `^${packageJson.version}`,
					},
				},
			},
			{
				description: 'package eslint config (For @alexaegis/vitest only)',
				executor: 'fileCopy',
				packageKind: 'regular',
				formatWithPrettier: true,
				targetFile: 'eslint.config.js',
				packageJsonFilter: {
					name: /^@alexaegis\/vite(st)?$/,
				},
				templateVariables: {
					imports: "import eslintConfigCore from '@alexaegis/eslint-config-core';",
					configs: '[...eslintConfigCore]',
				},
				sourcePluginPackageName: packageJson.name,
				sourceFile: join('static', 'eslint.config.js.txt'),
			},
			{
				description: 'workspace eslint dependencies',
				executor: 'packageJson',
				packageKind: 'root',
				data: {
					devDependencies: {
						'@alexaegis/eslint-config-core': `^${packageJson.version}`,
						eslint: packageJson.devDependencies.eslint,
						'@types/eslint': packageJson.devDependencies['@types/eslint'],
					},
				},
			},
			{
				description: 'workspace eslint scripts',
				executor: 'packageJson',
				packageKind: 'root',
				data: {
					scripts: {
						'lint:es': 'turbo run lint:es_ --concurrency 16',
						'lint:es_':
							"eslint --max-warnings=0 --no-error-on-unmatched-pattern --ignore-pattern 'packages/**' --ignore-pattern 'libs/**' --ignore-pattern 'apps/**' --ignore-pattern 'examples/**' --ignore-pattern 'fixtures/**' .",
						'lint:es:fix': 'turbo run lint:es:fix_ --concurrency 16',
						'lint:es:fix_':
							"eslint --fix --no-error-on-unmatched-pattern --ignore-pattern 'packages/**' --ignore-pattern 'libs/**' --ignore-pattern 'apps/**' --ignore-pattern 'examples/**' --ignore-pattern 'fixtures/**' .",
					},
				},
			},
			{
				description: 'package eslint scripts',
				executor: 'packageJson',
				packageKind: 'regular',
				data: {
					scripts: {
						'lint:es': 'turbo run lint:es_ --concurrency 16 --filter ${packageName}',
						'lint:es_': 'eslint --max-warnings=0 --no-error-on-unmatched-pattern .', // no --fix to make CI fail
						'lint:es:fix':
							'turbo run lint:es:fix_ --concurrency 16 --filter ${packageName}',
						'lint:es:fix_': 'eslint --fix --no-error-on-unmatched-pattern .',
					},
				},
			},
		],
	};
};

export default plugin;
