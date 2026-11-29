import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as library from './index.js';

const lintStagedEntry = createRequire(import.meta.url).resolve('lint-staged');
const { parseArgsStringToArgv } = createRequire(lintStagedEntry)('string-argv') as {
	parseArgsStringToArgv: (value: string) => string[];
};

const getTsMatcher = (): ((filenames: readonly string[]) => string[]) => {
	const config = library.lintStagedConfig as Record<
		string,
		string | string[] | ((filenames: readonly string[]) => string | string[])
	>;
	const tsMatcher = config['**/*.(ts|js|cts|cjs|mts|mjs|jsx|tsx|tsconfig*.json)?(x)'];
	expect(typeof tsMatcher).toBe('function');
	return tsMatcher as (filenames: readonly string[]) => string[];
};

describe('library', () => {
	let workDir: string;

	beforeEach(() => {
		workDir = mkdtempSync(join(tmpdir(), 'lint-staged-config-'));
	});

	afterEach(() => {
		rmSync(workDir, { recursive: true, force: true });
	});

	it('should be defined', () => {
		expect(library).toBeDefined();
	});

	it.each([['my app'], ["alice's app"], ['say "hi" app'], ['$HOME app']])(
		'should quote tsconfig paths cleanly for string-argv (%s)',
		(folderName) => {
			const pkgDir = join(workDir, folderName);
			mkdirSync(join(pkgDir, 'src'), { recursive: true });
			const tsconfigPath = join(pkgDir, 'tsconfig.json');
			const sourceFile = join(pkgDir, 'src', 'index.ts');
			writeFileSync(tsconfigPath, '{}');
			writeFileSync(sourceFile, 'export {};\n');

			const commands = getTsMatcher()([sourceFile]);
			expect(commands).toHaveLength(1);
			expect(parseArgsStringToArgv(commands[0] ?? '')).toEqual([
				'tsc',
				'--noEmit',
				'--project',
				tsconfigPath.replaceAll('\\', '/'),
			]);
		},
	);

	it.each([
		[String.raw`C:\Users\my app\tsconfig.json`, 'C:/Users/my app/tsconfig.json'],
		[String.raw`\\server\share\my app\tsconfig.json`, '//server/share/my app/tsconfig.json'],
		['/tmp/say "hi"/tsconfig.json', '/tmp/say "hi"/tsconfig.json'],
		["/tmp/alice's app/tsconfig.json", "/tmp/alice's app/tsconfig.json"],
		['/tmp/$HOME/tsconfig.json', '/tmp/$HOME/tsconfig.json'],
	])('normalizes and quotes %j for string-argv', (input, expectedArg) => {
		const command = `tsc --noEmit --project ${library.quoteProjectPath(input)}`;
		expect(parseArgsStringToArgv(command)).toEqual([
			'tsc',
			'--noEmit',
			'--project',
			expectedArg,
		]);
	});

	it('throws when a path contains both single and double quotes', () => {
		expect(() => library.quoteProjectPath('/tmp/a\'b"c/tsconfig.json')).toThrow(
			/single and double quotes/,
		);
	});
});
