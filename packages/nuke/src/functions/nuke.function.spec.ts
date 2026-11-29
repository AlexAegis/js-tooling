import { createMockLogger } from '@alexaegis/logging/mocks';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nuke } from './nuke.function.ts';

const createWorkspaceFixture = async (
	baseDir: string,
): Promise<{
	rootDir: string;
	pkgADir: string;
	pkgBDir: string;
	outsideDir: string;
}> => {
	const rootDir = join(baseDir, 'workspace');
	const pkgADir = join(rootDir, 'packages', 'pkg-a');
	const pkgBDir = join(rootDir, 'packages', 'pkg-b');
	const outsideDir = join(baseDir, 'outside');

	await mkdir(pkgADir, { recursive: true });
	await mkdir(pkgBDir, { recursive: true });
	await mkdir(outsideDir, { recursive: true });

	await writeFile(
		join(rootDir, 'package.json'),
		JSON.stringify({ name: 'root-ws', private: true, workspaces: ['packages/*'] }),
	);
	await writeFile(join(rootDir, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n');
	await writeFile(join(pkgADir, 'package.json'), JSON.stringify({ name: '@test/pkg-a' }));
	await writeFile(join(pkgBDir, 'package.json'), JSON.stringify({ name: '@test/pkg-b' }));
	await writeFile(join(outsideDir, 'keep.txt'), 'safe');

	return { rootDir, pkgADir, pkgBDir, outsideDir };
};

describe('nuke', () => {
	let baseDir: string;
	let previousExitCode: typeof process.exitCode;

	beforeEach(async () => {
		previousExitCode = process.exitCode;
		process.exitCode = undefined;
		baseDir = await mkdtemp(join(tmpdir(), 'nuke-spec-'));
	});

	afterEach(async () => {
		process.exitCode = previousExitCode;
		await rm(baseDir, { recursive: true, force: true });
	});

	it('preserves node_modules when skipNodeModules is true', async () => {
		const { rootDir, pkgADir } = await createWorkspaceFixture(baseDir);
		const { logger } = createMockLogger(vi);

		await mkdir(join(rootDir, 'node_modules'), { recursive: true });
		await mkdir(join(pkgADir, 'node_modules'), { recursive: true });
		await mkdir(join(pkgADir, 'dist'), { recursive: true });

		await nuke({ cwd: rootDir, skipNodeModules: true, logger });

		expect(existsSync(join(rootDir, 'node_modules'))).toBe(true);
		expect(existsSync(join(pkgADir, 'node_modules'))).toBe(true);
		expect(existsSync(join(pkgADir, 'dist'))).toBe(false);
		expect(process.exitCode).toBeUndefined();
	});

	it('preserves tracked lockfiles by default and deletes them with force', async () => {
		const { rootDir } = await createWorkspaceFixture(baseDir);
		const { logger } = createMockLogger(vi);

		await writeFile(join(rootDir, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
		await writeFile(join(rootDir, 'package-lock.json'), '{}');

		await nuke({ cwd: rootDir, logger });

		expect(existsSync(join(rootDir, 'pnpm-lock.yaml'))).toBe(true);
		expect(existsSync(join(rootDir, 'package-lock.json'))).toBe(true);

		await nuke({ cwd: rootDir, force: true, logger });

		expect(existsSync(join(rootDir, 'pnpm-lock.yaml'))).toBe(false);
		expect(existsSync(join(rootDir, 'package-lock.json'))).toBe(false);
	});

	it('rejects targets equal to the package directory or escaping outside it', async () => {
		const { rootDir, pkgADir, outsideDir } = await createWorkspaceFixture(baseDir);
		const { logger, mockLogger } = createMockLogger(vi);

		await nuke({
			cwd: rootDir,
			nukeList: ['.', '', '../outside', '../../../outside'],
			nukeGlobs: [],
			logger,
		});

		expect(existsSync(rootDir)).toBe(true);
		expect(existsSync(pkgADir)).toBe(true);
		expect(existsSync(join(outsideDir, 'keep.txt'))).toBe(true);
		expect(mockLogger.error).toHaveBeenCalled();
		expect(process.exitCode).toBe(1);
	});

	it('matches dontNukeIn against relative paths and package names', async () => {
		const { rootDir, pkgADir, pkgBDir } = await createWorkspaceFixture(baseDir);
		const { logger } = createMockLogger(vi);

		await mkdir(join(rootDir, 'dist'), { recursive: true });
		await mkdir(join(pkgADir, 'dist'), { recursive: true });
		await mkdir(join(pkgBDir, 'dist'), { recursive: true });

		await nuke({
			cwd: rootDir,
			dontNukeIn: ['packages/pkg-a', '@test/pkg-b'],
			logger,
		});

		expect(existsSync(join(rootDir, 'dist'))).toBe(false);
		expect(existsSync(join(pkgADir, 'dist'))).toBe(true);
		expect(existsSync(join(pkgBDir, 'dist'))).toBe(true);
	});

	it('cleans subpackages when skipWorkspaceRoot is true', async () => {
		const { rootDir, pkgADir } = await createWorkspaceFixture(baseDir);
		const { logger } = createMockLogger(vi);

		await mkdir(join(rootDir, 'dist'), { recursive: true });
		await mkdir(join(pkgADir, 'dist'), { recursive: true });

		await nuke({ cwd: rootDir, skipWorkspaceRoot: true, logger });

		expect(existsSync(join(rootDir, 'dist'))).toBe(true);
		expect(existsSync(join(pkgADir, 'dist'))).toBe(false);
	});

	it('logs errors and sets non-zero exitCode when rm fails', async () => {
		const { rootDir, pkgADir } = await createWorkspaceFixture(baseDir);
		const { logger, mockLogger } = createMockLogger(vi);

		const lockedDir = join(pkgADir, 'locked');
		const blockedTarget = join(lockedDir, 'target');
		await mkdir(blockedTarget, { recursive: true });
		await writeFile(join(blockedTarget, 'file.txt'), 'data');
		await chmod(lockedDir, 0o500);

		try {
			await nuke({
				cwd: rootDir,
				nukeList: ['locked/target'],
				nukeGlobs: [],
				logger,
			});

			expect(mockLogger.error).toHaveBeenCalled();
			expect(process.exitCode).toBe(1);
		} finally {
			await chmod(lockedDir, 0o700);
		}
	});

	it('refuses targets traversing through a symlinked parent directory outside the package', async () => {
		const { rootDir, pkgADir, outsideDir } = await createWorkspaceFixture(baseDir);
		const { logger, mockLogger } = createMockLogger(vi);

		await symlink(outsideDir, join(pkgADir, 'link'));

		await nuke({
			cwd: rootDir,
			nukeList: ['link/keep.txt'],
			nukeGlobs: [],
			logger,
		});

		expect(existsSync(join(outsideDir, 'keep.txt'))).toBe(true);
		expect(mockLogger.error).toHaveBeenCalled();
		expect(process.exitCode).toBe(1);
	});

	it('enforces skipNodeModules for trailing slashes, nested paths, and globs', async () => {
		const { rootDir, pkgADir } = await createWorkspaceFixture(baseDir);
		const { logger } = createMockLogger(vi);

		await mkdir(join(rootDir, 'node_modules'), { recursive: true });
		await mkdir(join(pkgADir, 'node_modules'), { recursive: true });
		const depFile = join(pkgADir, 'node_modules', 'dep.js');
		await writeFile(depFile, '');
		await mkdir(join(pkgADir, 'sub', 'node_modules'), { recursive: true });
		await mkdir(join(pkgADir, 'dist'), { recursive: true });

		await nuke({
			cwd: rootDir,
			skipNodeModules: true,
			nukeList: ['node_modules/', 'dist'],
			nukeMore: ['sub/node_modules'],
			nukeGlobs: [],
			nukeMoreGlobs: ['node_modules/**'],
			logger,
		});

		expect(existsSync(join(rootDir, 'node_modules'))).toBe(true);
		expect(existsSync(join(pkgADir, 'node_modules'))).toBe(true);
		expect(existsSync(depFile)).toBe(true);
		expect(existsSync(join(pkgADir, 'sub', 'node_modules'))).toBe(true);
		expect(existsSync(join(pkgADir, 'dist'))).toBe(false);
		expect(process.exitCode).toBeUndefined();

		await nuke({
			cwd: rootDir,
			skipNodeModules: false,
			nukeList: [],
			nukeGlobs: [],
			nukeMoreGlobs: ['node_modules/**'],
			logger,
		});

		expect(existsSync(depFile)).toBe(false);
		expect(process.exitCode).toBeUndefined();
	});

	it('prunes overlapping descendant targets so nested deletions do not race', async () => {
		const { rootDir, pkgADir } = await createWorkspaceFixture(baseDir);
		const { logger, mockLogger } = createMockLogger(vi);

		await mkdir(join(pkgADir, 'dist', 'sub'), { recursive: true });
		await writeFile(join(pkgADir, 'dist', 'sub', 'bundle.js'), 'export {};\n');

		await nuke({
			cwd: rootDir,
			nukeList: ['dist', 'dist/sub', 'dist/sub/bundle.js'],
			nukeGlobs: [],
			logger,
		});

		expect(existsSync(join(pkgADir, 'dist'))).toBe(false);
		expect(mockLogger.error).not.toHaveBeenCalled();
		expect(process.exitCode).toBeUndefined();
	});

	it('does not mutate lastIndex on global regexes in dontNukeIn', async () => {
		const { rootDir, pkgADir, pkgBDir } = await createWorkspaceFixture(baseDir);
		const { logger } = createMockLogger(vi);

		await mkdir(join(rootDir, 'dist'), { recursive: true });
		await mkdir(join(pkgADir, 'dist'), { recursive: true });
		await mkdir(join(pkgBDir, 'dist'), { recursive: true });

		const skipRegex = /pkg-/g;
		await nuke({
			cwd: rootDir,
			dontNukeIn: [skipRegex],
			logger,
		});

		expect(existsSync(join(rootDir, 'dist'))).toBe(false);
		expect(existsSync(join(pkgADir, 'dist'))).toBe(true);
		expect(existsSync(join(pkgBDir, 'dist'))).toBe(true);
		expect(skipRegex.lastIndex).toBe(0);
	});

	it('throws when cwd is outside any workspace', async () => {
		const { outsideDir } = await createWorkspaceFixture(baseDir);
		const { logger } = createMockLogger(vi);

		await expect(nuke({ cwd: outsideDir, logger })).rejects.toThrow('not in a workspace!');
	});

	it('deletes direct symlink targets without deleting their destination', async () => {
		const { rootDir, pkgADir, outsideDir } = await createWorkspaceFixture(baseDir);
		const { logger, mockLogger } = createMockLogger(vi);

		await symlink(outsideDir, join(pkgADir, 'dist'));

		await nuke({
			cwd: rootDir,
			nukeList: ['dist'],
			nukeGlobs: [],
			logger,
		});

		expect(existsSync(join(pkgADir, 'dist'))).toBe(false);
		expect(existsSync(join(outsideDir, 'keep.txt'))).toBe(true);
		expect(mockLogger.error).not.toHaveBeenCalled();
		expect(process.exitCode).toBeUndefined();
	});

	it('matches dontNukeIn with non-global regexes', async () => {
		const { rootDir, pkgADir, pkgBDir } = await createWorkspaceFixture(baseDir);
		const { logger } = createMockLogger(vi);

		await mkdir(join(pkgADir, 'dist'), { recursive: true });
		await mkdir(join(pkgBDir, 'dist'), { recursive: true });

		await nuke({
			cwd: rootDir,
			dontNukeIn: [/pkg-b/],
			nukeList: ['dist'],
			nukeGlobs: [],
			logger,
		});

		expect(existsSync(join(pkgADir, 'dist'))).toBe(false);
		expect(existsSync(join(pkgBDir, 'dist'))).toBe(true);
		expect(process.exitCode).toBeUndefined();
	});

	it('enforces deeper package ownership when root and subpackage share a target path', async () => {
		const { rootDir, pkgADir } = await createWorkspaceFixture(baseDir);
		const { logger, mockLogger } = createMockLogger(vi);

		const sharedDir = join(rootDir, 'shared');
		await mkdir(sharedDir, { recursive: true });
		await writeFile(join(sharedDir, 'keep.txt'), 'safe');
		await symlink(sharedDir, join(pkgADir, 'escape'));

		await nuke({
			cwd: rootDir,
			nukeList: ['packages/pkg-a/escape/keep.txt', 'escape/keep.txt'],
			nukeGlobs: ['packages/pkg-a/escape/keep.txt'],
			logger,
		});

		expect(existsSync(join(sharedDir, 'keep.txt'))).toBe(true);
		expect(mockLogger.error).toHaveBeenCalledWith(
			expect.stringContaining('escaping package via symlink'),
		);
		expect(process.exitCode).toBe(1);
	});

	it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
		'ignores ENOTDIR paths and logs inspection errors on unreadable parents',
		async () => {
			const { rootDir, pkgADir } = await createWorkspaceFixture(baseDir);
			const { logger, mockLogger } = createMockLogger(vi);

			const filePath = join(pkgADir, 'not-a-dir');
			await writeFile(filePath, 'file');
			const sealedDir = join(pkgADir, 'sealed');
			const sealedTarget = join(sealedDir, 'dist');
			await mkdir(sealedDir, { recursive: true });
			await writeFile(sealedTarget, 'data');
			await chmod(sealedDir, 0o400);

			try {
				await nuke({
					cwd: rootDir,
					nukeList: ['not-a-dir/child', 'sealed/dist'],
					nukeGlobs: [],
					logger,
				});

				expect(existsSync(filePath)).toBe(true);
				expect(mockLogger.error).toHaveBeenCalledTimes(1);
				expect(mockLogger.error).toHaveBeenCalledWith(
					expect.stringContaining(
						`failed to inspect ${join('packages', 'pkg-a', 'sealed', 'dist')}:`,
					),
					expect.anything(),
				);
				expect(process.exitCode).toBe(1);
			} finally {
				await chmod(sealedDir, 0o700);
			}

			expect(existsSync(sealedTarget)).toBe(true);
		},
	);
});
