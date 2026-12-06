import { createMockLogger } from '@alexaegis/logging/mocks';
import type {
	AutotoolElementFileCopy,
	AutotoolPluginFactory,
	AutotoolPluginObject,
	NormalizedAutotoolPluginOptions,
	WorkspacePackage,
} from 'autotool-plugin';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import plugin from './index.js';
import { keepExistingYamlKeys } from './keep-existing-yaml-keys.transformer.js';

const template = `# managed-by-autotool
packages:
  - packages/*

overrides:
  '@types/node': ^24.19.2
`;

const managedWithViteOverride = `# managed-by-autotool
overrides:
  vite: ^8.1.0
`;

describe('keepExistingYamlKeys', () => {
	let rootPath: string;
	let targetPath: string;
	const { logger, mockLogger } = createMockLogger(vi);

	beforeEach(async () => {
		vi.clearAllMocks();
		rootPath = await mkdtemp(join(tmpdir(), 'autotool-plugin-workspace-'));
		targetPath = join(rootPath, 'pnpm-workspace.yaml');
	});

	afterEach(async () => {
		await rm(rootPath, { recursive: true, force: true });
	});

	it('should return the template when the target file does not exist', () => {
		expect(keepExistingYamlKeys(targetPath, logger)(template)).toBe(template);
		expect(mockLogger.warn).not.toHaveBeenCalled();
	});

	it('should preserve an extra key from the existing file and log it', async () => {
		await writeFile(targetPath, managedWithViteOverride);

		expect(keepExistingYamlKeys(targetPath, logger)(template)).toBe(
			`${template}  vite: ^8.1.0\n`,
		);
		expect(mockLogger.info).toHaveBeenCalledWith(
			`Preserving extra keys in ${targetPath}: overrides.vite`,
		);
	});

	it('should leave the existing file unchanged when the merged YAML cannot be serialized', async () => {
		const aliased = '# managed-by-autotool\npackages: &globs\n  - apps/*\nextra: *globs\n';
		await writeFile(targetPath, aliased);

		expect(keepExistingYamlKeys(targetPath, logger)(template)).toBe(aliased);
		expect(mockLogger.warn).toHaveBeenCalledWith(
			expect.stringContaining(`Leaving ${targetPath} unchanged:`),
		);
	});

	it('should return the template and warn when the existing file fails to parse', async () => {
		await writeFile(targetPath, '# managed-by-autotool\noverrides: [vite\n');

		expect(keepExistingYamlKeys(targetPath, logger)(template)).toBe(template);
		expect(mockLogger.warn).toHaveBeenCalledWith(
			expect.stringContaining(`Overwriting ${targetPath} with template:`),
		);
	});

	it('should return the template and warn when the existing file cannot be read', async () => {
		await mkdir(targetPath);

		expect(keepExistingYamlKeys(targetPath, logger)(template)).toBe(template);
		expect(mockLogger.warn).toHaveBeenCalledWith(
			`Failed to read ${targetPath} (overwriting with template):`,
			expect.any(Error),
		);
	});

	it('should preserve extra keys in the workspace root pnpm-workspace.yaml through the plugin', async () => {
		await writeFile(targetPath, managedWithViteOverride);
		const rootWorkspacePackage: WorkspacePackage = {
			workspacePackagePatterns: [],
			packageJson: {},
			packageJsonPath: join(rootPath, 'package.json'),
			packageKind: 'root',
			packagePath: rootPath,
			packagePathFromRootPackage: '.',
		};
		const options: NormalizedAutotoolPluginOptions = {
			cwd: join(rootPath, 'packages', 'some-package'),
			dry: true,
			force: false,
			logger,
			rootWorkspacePackage,
			allWorkspacePackages: [rootWorkspacePackage],
			packageManager: { installCommand: 'pnpm i', name: 'pnpm' },
		};
		const distributedTemplate = await readFile(
			join(import.meta.dirname, '..', 'static', 'pnpm-workspace.yaml'),
			'utf8',
		);

		const pluginObject = (await (plugin as AutotoolPluginFactory)(
			options,
		)) as AutotoolPluginObject;
		const element = (pluginObject.elements as AutotoolElementFileCopy[]).find(
			(candidate) => candidate.targetFile === 'pnpm-workspace.yaml',
		);
		const content = element?.transformers?.reduce(
			(text, transformer) => transformer(text),
			distributedTemplate,
		);

		expect(element?.executor).toBe('fileCopy');
		expect(parse(content ?? '')).toHaveProperty(['overrides', 'vite'], '^8.1.0');
	});
});
