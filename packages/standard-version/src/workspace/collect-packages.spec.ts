import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { collectPackages } from './collect-packages.js';

describe('collectPackages', () => {
	let emptyDir: string;

	beforeEach(() => {
		emptyDir = mkdtempSync(join(tmpdir(), 'standard-version-collect-'));
	});

	afterEach(() => {
		vi.restoreAllMocks();
		rmSync(emptyDir, { recursive: true, force: true });
	});

	it('terminates instead of overflowing the stack for relative paths outside a workspace', () => {
		vi.spyOn(process, 'cwd').mockReturnValue(emptyDir);

		expect(() => collectPackages('.')).toThrow('not in a workspace');
		expect(() => collectPackages('foo/bar')).toThrow('not in a workspace');
	});

	it('collects the workspace root and subpackages from a nested package directory', () => {
		const pkgADir = join(emptyDir, 'packages', 'pkg-a');
		mkdirSync(pkgADir, { recursive: true });
		writeFileSync(
			join(emptyDir, 'package.json'),
			JSON.stringify({ name: 'root-ws', private: true, workspaces: ['packages/*'] }),
		);
		writeFileSync(join(emptyDir, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n');
		writeFileSync(join(pkgADir, 'package.json'), JSON.stringify({ name: '@test/pkg-a' }));

		const { workspacePackage, subPackages } = collectPackages(pkgADir);

		expect(workspacePackage.packagePath).toBe(emptyDir);
		expect(subPackages).toHaveLength(1);
		expect(subPackages[0]?.packageJson.name).toBe('@test/pkg-a');
	});
});
