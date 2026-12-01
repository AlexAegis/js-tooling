import { execFileSync } from 'node:child_process';
import { chmod, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { turnIntoExecutable } from './turn-into-executable.function.js';

describe('turnIntoExecutable (filesystem)', () => {
	let workDir: string;

	beforeEach(async () => {
		workDir = await mkdtemp(join(tmpdir(), 'fs-executable-'));
	});

	afterEach(async () => {
		await rm(workDir, { recursive: true, force: true });
	});

	it('preserves existing permissions when adding owner execute bit', async () => {
		for (const [name, initialMode, expectedMode] of [
			['private.txt', 0o600, 0o700],
			['group.txt', 0o664, 0o764],
			['other-exec.txt', 0o601, 0o701],
		] as const) {
			const filePath = join(workDir, name);
			await writeFile(filePath, 'hello\n');
			await chmod(filePath, initialMode);

			await turnIntoExecutable(filePath);

			const updated = await stat(filePath);
			expect(updated.mode & 0o777).toBe(expectedMode);
		}
	});

	it('makes a TypeScript file directly executable on Linux', async () => {
		const scriptPath = join(workDir, 'hello.ts');
		await writeFile(scriptPath, 'const greeting: string = "ok";\nconsole.log(greeting);\n');
		await chmod(scriptPath, 0o600);

		await turnIntoExecutable(scriptPath);

		const updated = await stat(scriptPath);
		expect(updated.mode & 0o777).toBe(0o700);

		const output = execFileSync(scriptPath, { encoding: 'utf8' });
		expect(output.trim()).toBe('ok');
	});
});
