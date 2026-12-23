import type { Rule } from 'eslint';

export const minLinesRule: Rule.RuleModule = {
	meta: {
		type: 'suggestion',
		schema: [{ type: 'integer' }],
		messages: {
			tooHigh: 'Ceiling {{ceiling}}, file has {{lines}} lines. Lower or remove the ceiling.',
		},
	},
	create: (context) => ({
		Program: (node) => {
			const [ceiling] = context.options as [number];
			const { lines } = context.sourceCode;
			const lineCount = lines.at(-1) === '' ? lines.length - 1 : lines.length;
			if (lineCount < ceiling) {
				context.report({
					node,
					messageId: 'tooHigh',
					data: { ceiling: String(ceiling), lines: String(lineCount) },
				});
			}
		},
	}),
};
