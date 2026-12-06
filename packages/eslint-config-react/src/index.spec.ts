import eslintConfigCore from '@alexaegis/eslint-config-core';
import { TSESLint } from '@typescript-eslint/utils';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import eslintConfigReact, * as library from './index.js';

describe('library', () => {
	it('should be defined', () => {
		expect(library).toBeDefined();
	});
});

describe('eslintConfigReact', { timeout: 20_000 }, () => {
	const eslint = new TSESLint.ESLint({
		overrideConfigFile: true,
		overrideConfig: [...eslintConfigCore, ...eslintConfigReact],
	});

	const getRuleEntry = async (filePath: string, rule: string): Promise<unknown> => {
		const config = (await eslint.calculateConfigForFile(filePath)) as
			TSESLint.FlatConfig.Config | undefined;
		return config?.rules?.[rule];
	};

	const getRuleSeverity = async (filePath: string, rule: string): Promise<unknown> => {
		const ruleEntry = await getRuleEntry(filePath, rule);
		return Array.isArray(ruleEntry) ? ruleEntry[0] : ruleEntry;
	};

	it.each(['src/component.tsx', 'src/use-counter.ts', 'src/nested/view.spec.tsx'])(
		'should apply the strict type checked react rules to %s',
		async (filePath) => {
			expect(await getRuleSeverity(filePath, '@eslint-react/rules-of-hooks')).toBe(2);
			expect(
				await getRuleSeverity(filePath, '@eslint-react/no-leaked-conditional-rendering'),
			).toBe(2);
			expect(await getRuleSeverity(filePath, '@eslint-react/no-class-component')).toBe(2);
		},
	);

	it.each(['eslint.config.js', 'src/index.js'])(
		'should not apply the react rules to the javascript file %s',
		async (filePath) => {
			expect(await getRuleSeverity(filePath, '@eslint-react/rules-of-hooks')).toBeUndefined();
		},
	);

	it('should allow promise returning functions in jsx attributes', async () => {
		expect(
			await getRuleEntry('src/component.tsx', '@typescript-eslint/no-misused-promises'),
		).toEqual([2, { checksVoidReturn: { attributes: false } }]);
	});

	it('should lint react tsx violations, allowed patterns and js files end-to-end', async () => {
		const workDir = await mkdtemp(join(tmpdir(), 'eslint-react-lint-'));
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
					jsx: 'react-jsx',
					lib: ['esnext'],
					types: [],
					skipLibCheck: true,
				},
				include: ['**/*.d.ts', '**/*.ts', '**/*.tsx'],
			}),
		);

		await writeFile(
			join(workDir, 'ambient.d.ts'),
			[
				'declare namespace JSX {',
				'\tinterface Element {',
				'\t\treadonly kind: symbol;',
				'\t}',
				'\tinterface IntrinsicElements {',
				'\t\tdiv: { children?: unknown };',
				'\t\tspan: Record<string, never>;',
				"\t\tbutton: { type?: 'button' | 'submit' | 'reset'; onClick?: () => void };",
				'\t}',
				'}',
				"declare module 'react' {",
				'\texport class Component {',
				'\t\trender(): JSX.Element;',
				'\t}',
				'\texport function useState<T>(initial: T): [T, (next: T) => void];',
				'\texport function useEffect(effect: () => void, deps?: readonly unknown[]): void;',
				'\texport function useRef<T>(initial: T): { current: T };',
				'}',
				"declare module 'react/jsx-runtime' {",
				'\texport function jsx(type: unknown, props: unknown): JSX.Element;',
				'\texport function jsxs(type: unknown, props: unknown): JSX.Element;',
				'}',
				'',
			].join('\n'),
		);

		const violationsFile = join(workDir, 'violations.tsx');
		await writeFile(
			violationsFile,
			[
				"import { Component, useEffect, useState } from 'react';",
				'',
				'export const BadComponent = ({',
				'\tflag,',
				'\tcount,',
				'\tconsume,',
				'}: {',
				'\tflag: boolean;',
				'\tcount: number;',
				'\tconsume: (value: number) => void;',
				'}): JSX.Element => {',
				'\tif (flag) {',
				'\t\tuseState(0);',
				'\t}',
				'\tuseEffect(() => {',
				'\t\tconsume(count);',
				'\t}, []);',
				'\treturn <div>{count && <span />}</div>;',
				'};',
				'',
				'export class LegacyComponent extends Component {',
				'\tpublic override render(): JSX.Element {',
				'\t\treturn <div />;',
				'\t}',
				'}',
				'',
				'const invoke = (callback: () => void): void => {',
				'\tcallback();',
				'};',
				'',
				'invoke(async () => {',
				'\tawait Promise.resolve();',
				'});',
				'',
			].join('\n'),
		);

		const validFile = join(workDir, 'valid.tsx');
		await writeFile(
			validFile,
			[
				"import { useRef } from 'react';",
				'',
				'export const ValidComponent = (): JSX.Element => {',
				'\tconst elementRef = useRef<object | null>(null);',
				'\treturn (',
				'\t\t<div>',
				'\t\t\t{elementRef.current === null ? <span /> : undefined}',
				'\t\t\t<button',
				'\t\t\t\ttype="button"',
				'\t\t\t\tonClick={async () => {',
				'\t\t\t\t\tawait Promise.resolve();',
				'\t\t\t\t}}',
				'\t\t\t/>',
				'\t\t</div>',
				'\t);',
				'};',
				'',
			].join('\n'),
		);

		const jsFile = join(workDir, 'plain.js');
		await writeFile(
			jsFile,
			[
				'export const run = (flag, useState) => {',
				'\tif (flag) {',
				'\t\tuseState(0);',
				'\t}',
				'};',
				'',
			].join('\n'),
		);

		const tempEslint = new TSESLint.ESLint({
			cwd: workDir,
			overrideConfigFile: true,
			overrideConfig: [...eslintConfigCore, ...eslintConfigReact],
		});

		const [violationsResult, validResult, jsResult] = await tempEslint.lintFiles([
			violationsFile,
			validFile,
			jsFile,
		]);

		expect(violationsResult?.messages.filter((m) => m.fatal === true)).toEqual([]);
		const violationRuleIds = new Set(violationsResult?.messages.map((m) => m.ruleId));
		expect(violationRuleIds.has('@eslint-react/rules-of-hooks')).toBe(true);
		expect(violationRuleIds.has('@eslint-react/exhaustive-deps')).toBe(true);
		expect(violationRuleIds.has('@eslint-react/no-leaked-conditional-rendering')).toBe(true);
		expect(violationRuleIds.has('@eslint-react/no-class-component')).toBe(true);
		expect(violationRuleIds.has('@typescript-eslint/no-misused-promises')).toBe(true);

		expect(validResult?.messages).toEqual([]);

		const jsReactMessages = (jsResult?.messages ?? []).filter(
			(m) => m.fatal === true || m.ruleId?.startsWith('@eslint-react/'),
		);
		expect(jsReactMessages).toEqual([]);
	});
});
