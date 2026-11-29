import { TSESLint } from '@typescript-eslint/utils';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import tseslint from 'typescript-eslint';
import { describe, expect, it, onTestFinished } from 'vitest';
import eslintConfigSvelte, * as library from './index.js';

describe('library', () => {
	it('should be defined', () => {
		expect(library).toBeDefined();
	});
});

describe('eslintConfigSvelte', { timeout: 20_000 }, () => {
	const eslint = new TSESLint.ESLint({
		overrideConfigFile: true,
		overrideConfig: eslintConfigSvelte,
	});

	const getConfig = (filePath: string): Promise<TSESLint.FlatConfig.Config | undefined> =>
		eslint.calculateConfigForFile(filePath);

	const getRuleSeverity = async (filePath: string, rule: string): Promise<unknown> => {
		const config = await getConfig(filePath);
		const ruleEntry = config?.rules?.[rule];
		return Array.isArray(ruleEntry) ? ruleEntry[0] : ruleEntry;
	};

	it.each(['App.svelte', 'src/lib/component.svelte', 'src/routes/nested/+page.svelte'])(
		'should apply the svelte and type checked rules to %s',
		async (filePath) => {
			expect(await getRuleSeverity(filePath, 'svelte/no-at-html-tags')).toBe(2);
			expect(await getRuleSeverity(filePath, '@typescript-eslint/no-floating-promises')).toBe(
				2,
			);
			expect(await getRuleSeverity(filePath, '@typescript-eslint/no-unsafe-call')).toBe(2);
			expect(await getRuleSeverity(filePath, '@typescript-eslint/no-unsafe-assignment')).toBe(
				2,
			);
		},
	);

	it.each(['src/lib/component.svelte', 'src/lib/state.svelte.ts'])(
		'should parse %s with svelte-eslint-parser and its scripts with typescript-eslint',
		async (filePath) => {
			const config = await getConfig(filePath);

			expect(config?.languageOptions?.parser?.meta?.name).toBe('svelte-eslint-parser');
			expect(config?.languageOptions?.parserOptions?.['parser']).toBe(tseslint.parser);
		},
	);

	it('should type check svelte files with their nearest tsconfig', async () => {
		const config = await getConfig('src/routes/+page.svelte');

		expect(config?.languageOptions?.parserOptions?.project).toBe(true);
		expect(config?.languageOptions?.parserOptions?.extraFileExtensions).toEqual(['.svelte']);
	});

	it.each([
		'src/lib/component.svelte',
		'src/lib/state.svelte.ts',
		'src/lib/counter.svelte.spec.ts',
	])(
		'should replace prefer-const with svelte/prefer-const and allow state assignments in %s',
		async (filePath) => {
			expect(await getRuleSeverity(filePath, 'prefer-const')).toBe(0);
			expect(await getRuleSeverity(filePath, 'svelte/prefer-const')).toBe(2);
			expect(
				await getRuleSeverity(filePath, 'unicorn/no-top-level-assignment-in-function'),
			).toBe(0);
		},
	);

	it('should leave prefer-const to eslint-config-core in ts files', async () => {
		expect(await getRuleSeverity('src/lib/index.ts', 'prefer-const')).toBeUndefined();
		expect(await getRuleSeverity('src/lib/index.ts', 'svelte/prefer-const')).toBeUndefined();
	});

	it('should let the ts files share their program with the svelte files', async () => {
		const config = await getConfig('src/lib/index.ts');

		expect(config?.languageOptions?.parserOptions?.extraFileExtensions).toEqual(['.svelte']);
	});

	it('should report unsafe any calls and assignments in svelte script tags', async () => {
		const workDir = await mkdtemp(join(tmpdir(), 'eslint-svelte-unsafe-'));
		onTestFinished(async () => {
			await rm(workDir, { recursive: true, force: true });
		});

		await writeFile(
			join(workDir, 'tsconfig.json'),
			JSON.stringify({
				compilerOptions: {
					strict: true,
					target: 'esnext',
					module: 'esnext',
					moduleResolution: 'bundler',
					lib: ['es5'],
					types: [],
					skipLibCheck: true,
				},
				include: ['**/*.svelte', '**/*.ts'],
			}),
		);
		const svelteFile = join(workDir, 'Unsafe.svelte');
		const source = [
			'<script lang="ts">',
			'\tconst raw: any = () => 1;',
			'\tconst value: number = raw();',
			'</script>',
			'<p>{value}</p>',
			'',
		].join('\n');
		await writeFile(svelteFile, source);

		const tempEslint = new TSESLint.ESLint({
			cwd: workDir,
			overrideConfigFile: true,
			overrideConfig: eslintConfigSvelte,
		});
		const results = await tempEslint.lintFiles([svelteFile]);
		const ruleIds = new Set(results.flatMap((r) => r.messages.map((m) => m.ruleId)));

		expect(ruleIds.has('@typescript-eslint/no-unsafe-call')).toBe(true);
		expect(ruleIds.has('@typescript-eslint/no-unsafe-assignment')).toBe(true);
	});
});
