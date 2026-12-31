import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from 'prettier';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import prettierConfig from './index.js';

describe('prettier config', () => {
	let workspacePath: string;

	const optionsOf = async (fileName: string) =>
		resolveConfig(join(workspacePath, fileName), { useCache: false });

	beforeEach(() => {
		workspacePath = mkdtempSync(join(tmpdir(), 'prettier-config-'));
		writeFileSync(join(workspacePath, '.prettierrc.json'), JSON.stringify(prettierConfig));
	});

	afterEach(() => {
		rmSync(workspacePath, { recursive: true, force: true });
	});

	it('should format python files with spaces and 80 columns', async () => {
		expect(await optionsOf('main.py')).toMatchObject({
			useTabs: false,
			tabWidth: 4,
			printWidth: 80,
		});
	});

	it('should format other files with tabs and 100 columns', async () => {
		expect(await optionsOf('index.ts')).toMatchObject({
			useTabs: true,
			tabWidth: 4,
			printWidth: 100,
		});
	});
});
