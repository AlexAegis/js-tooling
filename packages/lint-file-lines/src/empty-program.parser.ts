import type { Linter } from 'eslint';

export const emptyProgramParser: Linter.Parser = {
	meta: { name: 'file-lines/empty-program' },
	parse: (text) => {
		const lines = text.split('\n');
		return {
			type: 'Program',
			body: [],
			tokens: [],
			comments: [],
			sourceType: 'module',
			range: [0, text.length],
			loc: {
				start: { line: 1, column: 0 },
				end: { line: lines.length, column: lines.at(-1)?.length ?? 0 },
			},
		};
	},
};
