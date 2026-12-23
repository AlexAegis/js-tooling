import { ESLint } from 'eslint';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fileLines, type FileLinesOptions } from './index.js';

const linesOf = (count: number, lineEnd = '\n'): string => `line${lineEnd}`.repeat(count);

const tooLong = (lines: number, limit = 420): string[] => [
	`File has too many lines (${String(lines)}). Maximum allowed is ${String(limit)}.`,
];

describe('fileLines', () => {
	let parent: string;
	let project: string;

	const write = (path: string, content: string): void => {
		const target = join(project, path);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, content);
	};

	const lint = async (options?: FileLinesOptions): Promise<Record<string, string[]>> => {
		const eslint = new ESLint({
			cwd: project,
			errorOnUnmatchedPattern: false,
			overrideConfigFile: true,
			overrideConfig: fileLines(options),
		});
		const results = await eslint.lintFiles('.');
		return Object.fromEntries(
			results
				.filter((result) => result.messages.length > 0)
				.map((result) => [
					relative(project, result.filePath),
					result.messages.map((message) => message.message),
				]),
		);
	};

	beforeEach(() => {
		parent = mkdtempSync(join(tmpdir(), 'lint-file-lines-'));
		project = join(parent, 'project');
		mkdirSync(project);
		vi.spyOn(process, 'cwd').mockReturnValue(project);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		rmSync(parent, { recursive: true });
	});

	describe('limit', () => {
		it.each([
			['an empty file', ''],
			['420 lines', linesOf(420)],
			['420 lines without a last line end', linesOf(420).trimEnd()],
			['420 lines with CRLF', linesOf(420, '\r\n')],
		])('should accept %s', async (_name, content) => {
			write('src/lib.rs', content);
			expect(await lint()).toEqual({});
		});

		it.each([
			['421 lines', linesOf(421)],
			['421 lines without a last line end', linesOf(421).trimEnd()],
			['421 lines with CRLF', linesOf(421, '\r\n')],
			['421 empty lines', '\n'.repeat(421)],
		])('should refuse %s', async (_name, content) => {
			write('src/lib.rs', content);
			expect(await lint()).toEqual({ 'src/lib.rs': tooLong(421) });
		});

		it('should ignore disable comments', async () => {
			write('index.js', `/* eslint-disable */\n${linesOf(420)}`);
			expect(await lint()).toEqual({ 'index.js': tooLong(421) });
		});
	});

	describe('files', () => {
		it.each([
			'index.ts',
			'app.svelte',
			'model.qnt',
			'.condition',
			'.hidden/setup.sh',
			'src/target/mod.rs',
			'src/[slug]/page.tsx',
		])('should check %s by its extension', async (path) => {
			write(path, linesOf(421));
			expect(await lint()).toEqual({ [path]: tooLong(421) });
		});

		it.each([
			'run',
			'release.tool',
			'.githooks/pre-commit',
			'a/.b/c/[d]/run',
			'(group)/run!',
			'#run',
			'!run',
			'target/run',
		])('should check %s by its shebang', async (path) => {
			write(path, `#!/bin/sh\n${linesOf(420)}`);
			expect(await lint()).toEqual({ [path]: tooLong(421) });
		});

		it.each(['readme.md', 'data.json', 'config.toml', 'notes'])(
			'should not check %s',
			async (path) => {
				write(path, linesOf(421));
				expect(await lint()).toEqual({});
			},
		);

		it('should check the files of more patterns', async () => {
			write('page.html', linesOf(421));
			write('page.md', linesOf(421));
			expect(await lint({ files: ['**/*.html'] })).toEqual({ 'page.html': tooLong(421) });
		});

		it('should not follow a link to a folder', async () => {
			write('scripts/run', `#!/bin/sh\n${linesOf(420)}`);
			symlinkSync('scripts', join(project, 'linked'));
			expect(await lint()).toEqual({ 'scripts/run': tooLong(421) });
		});

		it.skipIf(process.getuid?.() === 0)(
			'should skip ignored files and folders that cannot be read',
			async () => {
				write('.gitignore', '/private\n/data\n');
				write('private', '#!/bin/sh\n');
				write('data/run', '#!/bin/sh\n');
				write('run', `#!/bin/sh\n${linesOf(420)}`);
				chmodSync(join(project, 'private'), 0o000);
				chmodSync(join(project, 'data'), 0o000);
				const findings = await lint();
				chmodSync(join(project, 'data'), 0o700);
				expect(findings).toEqual({ run: tooLong(421) });
			},
		);
	});

	it.skipIf(process.getuid?.() === 0)(
		'should fail for a script that cannot be read',
		async () => {
			write('run', '#!/bin/sh\n');
			chmodSync(join(project, 'run'), 0o000);
			await expect(lint()).rejects.toThrow('EACCES');
		},
	);

	it('should work with the cache of ESLint', async () => {
		write('lib.rs', linesOf(421));
		const eslint = new ESLint({
			cache: true,
			cacheLocation: join(project, '.eslintcache'),
			cwd: project,
			overrideConfigFile: true,
			overrideConfig: fileLines(),
		});
		const [result] = await eslint.lintFiles('.');
		expect(result?.errorCount).toBe(1);
	});

	describe('ignores', () => {
		it('should leave out the files of the ignore patterns', async () => {
			write('vendor/lib.rs', linesOf(421));
			write('scripts/vendor/lib.rs', linesOf(421));
			expect(await lint({ ignores: ['vendor/**'] })).toEqual({
				'scripts/vendor/lib.rs': tooLong(421),
			});
		});

		it('should leave out the files of the ignore patterns that a .gitignore includes', async () => {
			write('.gitignore', '*\n!*/\n!*.rs\n');
			write('vendor/lib.rs', linesOf(421));
			write('lib.rs', linesOf(421));
			expect(await lint({ ignores: ['vendor/**'] })).toEqual({ 'lib.rs': tooLong(421) });
		});

		it('should leave out the files of each .gitignore below its folder', async () => {
			write('.gitignore', '/build\n');
			write('app/.gitignore', '/generated\n');
			write('empty/.gitignore', '');
			for (const folder of ['build', 'app/build', 'generated', 'app/generated', 'empty']) {
				write(`${folder}/lib.rs`, linesOf(421));
				write(`${folder}/run`, `#!/bin/sh\n${linesOf(420)}`);
			}
			const findings = await lint();
			expect(new Set(Object.keys(findings))).toEqual(
				new Set([
					'app/build/lib.rs',
					'app/build/run',
					'empty/lib.rs',
					'empty/run',
					'generated/lib.rs',
					'generated/run',
				]),
			);
		});

		it.each(['node_modules', '.git'])('should leave out %s', async (folder) => {
			write(`${folder}/pack/lib.js`, linesOf(421));
			write(`${folder}/pack/run`, `#!/bin/sh\n${linesOf(420)}`);
			expect(await lint()).toEqual({});
		});

		it.each(['.config', '(app)', 'z'])(
			'should prefer the .gitignore in %s to the one above it',
			async (folder) => {
				write('.gitignore', '*.sh\n');
				write(`${folder}/.gitignore`, '!keep.sh\n');
				write(`${folder}/keep.sh`, linesOf(421));
				write(`${folder}/other.sh`, linesOf(421));
				expect(await lint()).toEqual({ [`${folder}/keep.sh`]: tooLong(421) });
			},
		);

		it('should leave out the files of the .gitignore in a cache folder', async () => {
			write('.venv/CACHEDIR.TAG', '');
			write('.venv/.gitignore', '*\n');
			write('.venv/lib/pack.py', linesOf(421));
			expect(await lint()).toEqual({});
		});

		it('should not search for scripts in a cache folder', async () => {
			write('target/CACHEDIR.TAG', '');
			write('target/debug/run', `#!/bin/sh\n${linesOf(420)}`);
			expect(await lint()).toEqual({});
		});
	});

	describe('ceilings', () => {
		const ceilings = { 'src/[slug]/long.rs': 450 };

		it.each([
			['a file at its ceiling', linesOf(450)],
			['a file at its ceiling without a last line end', linesOf(450).trimEnd()],
		])('should accept %s', async (_name, content) => {
			write('src/[slug]/long.rs', content);
			expect(await lint({ ceilings })).toEqual({});
		});

		it('should refuse a file above its ceiling', async () => {
			write('src/[slug]/long.rs', linesOf(451));
			expect(await lint({ ceilings })).toEqual({ 'src/[slug]/long.rs': tooLong(451, 450) });
		});

		it('should refuse a file below its ceiling', async () => {
			write('src/[slug]/long.rs', linesOf(449));
			expect(await lint({ ceilings })).toEqual({
				'src/[slug]/long.rs': [
					'Ceiling 450, file has 449 lines. Lower or remove the ceiling.',
				],
			});
		});

		it('should keep the limit for the other files', async () => {
			write('src/[slug]/long.rs', linesOf(450));
			write('src/s/long.rs', linesOf(450));
			expect(await lint({ ceilings })).toEqual({ 'src/s/long.rs': tooLong(450) });
		});

		it.each([
			['a linked file', 'linked.rs'],
			['a file in a cache folder', 'cache/long.rs'],
		])('should apply a ceiling of %s', async (_name, path) => {
			write('src/long.rs', linesOf(450));
			write('cache/CACHEDIR.TAG', '');
			write('cache/long.rs', linesOf(450));
			symlinkSync('src/long.rs', join(project, 'linked.rs'));
			expect(await lint()).toHaveProperty([path]);
			expect(await lint({ ceilings: { [path]: 450 } })).not.toHaveProperty([path]);
		});

		it.each([
			['a missing file', { 'gone.rs': 450 }],
			['a folder', { 'folder.rs': 450 }],
			['a file within the limit', { 'src/lib.rs': 420 }],
			['a file that is no source file', { 'notes.md': 450 }],
			['a file of the ignore patterns', { 'vendor/lib.rs': 450 }],
			['a file of a .gitignore', { 'build/lib.rs': 450 }],
			['a file of a dependency', { 'node_modules/pack/lib.rs': 450 }],
			['a file of Git', { '.git/hooks/lib.rs': 450 }],
			['a file in a linked folder', { 'linked/long.rs': 450 }],
			['a file outside the project', { '../long.rs': 450 }],
			['a path in a longer form', { './src/long.rs': 450 }],
			['a path back into the project', { '../project/src/long.rs': 450 }],
		])('should throw for a ceiling of %s', (_name, staleCeilings) => {
			write('.gitignore', '/build\n');
			for (const path of [
				'src/lib.rs',
				'src/long.rs',
				'../long.rs',
				'folder.rs/notes.md',
				'notes.md',
				'vendor/lib.rs',
				'build/lib.rs',
				'node_modules/pack/lib.rs',
				'.git/hooks/lib.rs',
			]) {
				write(path, linesOf(450));
			}
			symlinkSync('src', join(project, 'linked'));
			expect(() => fileLines({ ceilings: staleCeilings, ignores: ['vendor/**'] })).toThrow(
				`more than 420 lines: ${Object.keys(staleCeilings).join(', ')}`,
			);
		});
	});
});
