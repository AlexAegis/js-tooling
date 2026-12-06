import eslintReact from '@eslint-react/eslint-plugin';
import { TSESLint } from '@typescript-eslint/utils';

const typescriptFiles = ['**/*.{ts,tsx,cts,mts}'];

export const eslintReactConfig: TSESLint.FlatConfig.ConfigArray = [
	{
		...(eslintReact.configs['strict-type-checked'] as TSESLint.FlatConfig.Config),
		files: typescriptFiles,
	},
	{
		files: typescriptFiles,
		rules: {
			'@typescript-eslint/no-misused-promises': [
				'error',
				{ checksVoidReturn: { attributes: false } },
			],
		},
	},
];

export default eslintReactConfig;
