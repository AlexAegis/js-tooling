import eslintConfigCore from '@alexaegis/eslint-config-core';
import { TSESLint } from '@typescript-eslint/utils';
import { describe, expect, it } from 'vitest';
import eslintConfigReact, * as library from './index.js';

describe('library', () => {
	it('should be defined', () => {
		expect(library).toBeDefined();
	});
});

describe('eslintConfigReact', () => {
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
});
