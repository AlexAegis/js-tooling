import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveConfig } from 'prettier';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const templatePath = fileURLToPath(new URL('../static/editorconfig', import.meta.url));

describe('editorconfig template', () => {
	let workspacePath: string;

	const formatOf = async (fileName: string) =>
		resolveConfig(join(workspacePath, fileName), { editorconfig: true, useCache: false });

	beforeEach(() => {
		workspacePath = mkdtempSync(join(tmpdir(), 'autotool-plugin-editorconfig-'));
		copyFileSync(templatePath, join(workspacePath, '.editorconfig'));
		writeFileSync(join(workspacePath, '.prettierrc.json'), '{}');
	});

	afterEach(() => {
		rmSync(workspacePath, { recursive: true, force: true });
	});

	it('should indent python files with four spaces', async () => {
		expect(await formatOf('main.py')).toMatchObject({ useTabs: false, tabWidth: 4 });
	});

	it('should indent markdown and yaml files with two spaces', async () => {
		for (const fileName of ['readme.md', 'ci.yml', 'pnpm-workspace.yaml'])
			expect(await formatOf(fileName)).toMatchObject({ useTabs: false, tabWidth: 2 });
	});

	it('should indent other files with tabs', async () => {
		expect(await formatOf('package.json')).toEqual({ useTabs: true, tabWidth: 4 });
	});

	it('should use single quotes in typescript and javascript files', async () => {
		for (const fileName of ['index.ts', 'index.js'])
			expect(await formatOf(fileName)).toEqual({
				useTabs: true,
				tabWidth: 4,
				singleQuote: true,
			});
	});
});
