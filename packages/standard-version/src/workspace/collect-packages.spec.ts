import { mkdtempSync, rmSync } from 'node:fs';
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
});
