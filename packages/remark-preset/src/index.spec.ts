import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { remark } from 'remark';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import preset, * as library from './index.js';

type ValidateLinksFileSet = NonNullable<Parameters<typeof library.remarkValidateLinksSafe>[1]>;
type Completer = ((set: ValidateLinksFileSet) => Promise<void> | void) & {
	pluginId?: string | symbol;
};
type TestVFile = Exclude<Parameters<ValidateLinksFileSet['add']>[0], string>;

const createTestFileSet = () => {
	const files: TestVFile[] = [];
	const origins: string[] = [];
	const pending: TestVFile[] = [];
	const completers: Completer[] = [];

	const fileSet = {
		use(completer: Completer) {
			const duplicate =
				(completer.pluginId !== undefined &&
					completers.some((existing) => existing.pluginId === completer.pluginId)) ||
				completers.includes(completer);
			if (!duplicate) {
				completers.push(completer);
			}
			return fileSet;
		},
		add(file: TestVFile) {
			const origin = file.history[0] ?? file.path;
			if (!origins.includes(origin)) {
				origins.push(origin);
				files.push(file);
				pending.push(file);
			}
			return fileSet;
		},
		valueOf() {
			return files;
		},
	};

	return {
		fileSet: fileSet as unknown as ValidateLinksFileSet,
		pending,
		completers,
	};
};

const withCleanGitEnv = async (fn: () => Promise<void>): Promise<void> => {
	const savedGitEnv: Record<string, string | undefined> = {
		GIT_DIR: process.env['GIT_DIR'],
		GIT_WORK_TREE: process.env['GIT_WORK_TREE'],
		GIT_INDEX_FILE: process.env['GIT_INDEX_FILE'],
	};
	delete process.env['GIT_DIR'];
	delete process.env['GIT_WORK_TREE'];
	delete process.env['GIT_INDEX_FILE'];
	try {
		await fn();
	} finally {
		for (const [key, value] of Object.entries(savedGitEnv)) {
			if (value === undefined) {
				// eslint-disable-next-line @typescript-eslint/no-dynamic-delete
				delete process.env[key];
			} else {
				process.env[key] = value;
			}
		}
	}
};

describe('library', () => {
	it('should be defined', () => {
		expect(library).toBeDefined();
	});
});

describe('remarkPreset', () => {
	let workDir: string;

	beforeEach(async () => {
		workDir = await mkdtemp(join(tmpdir(), 'remark-preset-'));
	});

	afterEach(async () => {
		await rm(workDir, { recursive: true, force: true });
	});

	it('validates local links outside a Git repository without failing on git remote', async () => {
		await writeFile(join(workDir, 'other.md'), '# Other\n');
		const result = await remark()
			.use(preset)
			.process({
				cwd: workDir,
				path: join(workDir, 'readme.md'),
				value: '# Title\n\nSee [other](./other.md) and [missing](./missing.md).\n',
			});

		const ruleIds = result.messages.map((message) => message.ruleId);
		expect(ruleIds).toContain('missing-file');
		expect(result.messages.some((message) => message.message.includes('git remote'))).toBe(
			false,
		);
	});

	it('enforces ordered list marker numbering', async () => {
		const valid = await remark()
			.use(preset)
			.process({
				cwd: workDir,
				path: join(workDir, 'valid.md'),
				value: '# List\n\n1. First\n2. Second\n',
			});
		expect(valid.messages.filter((m) => m.ruleId === 'ordered-list-marker-value')).toEqual([]);

		const invalid = await remark()
			.use(preset)
			.process({
				cwd: workDir,
				path: join(workDir, 'invalid.md'),
				value: '# List\n\n1. First\n1. Second\n',
			});
		expect(
			invalid.messages.filter((m) => m.ruleId === 'ordered-list-marker-value'),
		).toHaveLength(1);
	});

	it('disallows duplicate headings within a section while allowing them across sections', async () => {
		const acrossSections = await remark()
			.use(preset)
			.process({
				cwd: workDir,
				path: join(workDir, 'across.md'),
				value: '# Doc\n\n## Alpha\n\n### Usage\n\n## Beta\n\n### Usage\n',
			});
		expect(
			acrossSections.messages.filter((m) => m.ruleId?.startsWith('no-duplicate-headings')),
		).toEqual([]);

		const withinSection = await remark()
			.use(preset)
			.process({
				cwd: workDir,
				path: join(workDir, 'within.md'),
				value: '# Doc\n\n## Alpha\n\n### Usage\n\n### Usage\n',
			});
		expect(
			withinSection.messages.filter((m) => m.ruleId === 'no-duplicate-headings-in-section'),
		).toHaveLength(1);
		expect(withinSection.messages.filter((m) => m.ruleId === 'no-duplicate-headings')).toEqual(
			[],
		);
	});

	it('validates cross-file headings once when driven with a FileSet outside Git', async () => {
		const otherPath = join(workDir, 'other.md');
		const readmePath = join(workDir, 'readme.md');
		await writeFile(otherPath, '# Other\n\n## Existing\n');
		await writeFile(
			readmePath,
			'# Title\n\n[ok](./other.md#existing) [bad](./other.md#missing-heading) [gone](./missing.md)\n',
		);

		const { fileSet, pending, completers } = createTestFileSet();
		const processor = remark().use(library.remarkValidateLinksSafe, undefined, fileSet);

		const rootFile = await processor.process({
			cwd: workDir,
			path: readmePath,
			value: await readFile(readmePath, 'utf8'),
		});
		fileSet.add(rootFile);
		pending.pop();

		while (pending.length > 0) {
			const next = pending.shift();
			if (!next?.path) {
				continue;
			}
			const fullPath = resolve(next.cwd, next.path);
			try {
				next.value = await readFile(fullPath, 'utf8');
			} catch {
				continue;
			}
			await processor.process(next);
		}

		for (const completer of completers) {
			await completer(fileSet);
		}

		expect(completers).toHaveLength(1);
		expect(rootFile.messages.filter((m) => m.ruleId === 'missing-file')).toHaveLength(1);
		expect(
			rootFile.messages.filter((m) => m.ruleId === 'missing-heading-in-file'),
		).toHaveLength(1);
	});

	it('treats explicit null repository option the same as omitted outside Git', async () => {
		const result = await remark()
			// eslint-disable-next-line unicorn/no-null -- verifies remark-validate-links null repository handling
			.use(library.remarkValidateLinksSafe, { repository: null })
			.process({
				cwd: workDir,
				path: join(workDir, 'readme.md'),
				value: '# Title\n\nSee [missing](./missing.md).\n',
			});

		expect(result.messages.filter((m) => m.ruleId === 'missing-file')).toHaveLength(1);
		expect(result.messages.some((m) => m.message.includes('git remote'))).toBe(false);
	});

	it('validates local links inside a Git repository without an origin remote', async () => {
		await withCleanGitEnv(async () => {
			execFileSync('git', ['init', '-q'], { cwd: workDir });

			const result = await remark()
				.use(preset)
				.process({
					cwd: workDir,
					path: join(workDir, 'readme.md'),
					value: '# Title\n\nSee [missing](./missing.md).\n',
				});

			expect(result.messages.filter((m) => m.ruleId === 'missing-file')).toHaveLength(1);
			expect(
				result.messages.some(
					(m) =>
						m.message.includes('git remote') ||
						m.message.includes('Cannot find remote'),
				),
			).toBe(false);
		});
	});

	it('validates repository-hosted links inside a Git repository with an origin remote', async () => {
		await withCleanGitEnv(async () => {
			execFileSync('git', ['init', '-q'], { cwd: workDir });
			execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/owner/repo.git'], {
				cwd: workDir,
			});
			await writeFile(join(workDir, 'existing.md'), '# Existing\n');

			const result = await remark()
				.use(preset)
				.process({
					cwd: workDir,
					path: join(workDir, 'readme.md'),
					value: '# Title\n\n[ok](https://github.com/owner/repo/blob/main/existing.md) [missing](https://github.com/owner/repo/blob/main/missing.md)\n',
				});

			const missingFileMessages = result.messages.filter((m) => m.ruleId === 'missing-file');
			expect(missingFileMessages).toHaveLength(1);
			expect(missingFileMessages[0]?.message).toContain('missing.md');
		});
	});
});
