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

	it('should return the template when there is no file', () => {
		expect(keepExistingYamlKeys(targetPath, logger)(template)).toBe(template);
		expect(mockLogger.warn).not.toHaveBeenCalled();
	});

	it('should keep a key of the file that the template lacks and report it', async () => {
		await writeFile(targetPath, managedWithViteOverride);

		expect(keepExistingYamlKeys(targetPath, logger)(template)).toBe(
			`${template}  vite: ^8.1.0\n`,
		);
		expect(mockLogger.info).toHaveBeenCalledWith(
			`${targetPath} keeps keys that the template lacks: overrides.vite`,
		);
	});

	it('should return the file as it is when its kept keys cannot be written', async () => {
		const aliased = '# managed-by-autotool\npackages: &globs\n  - apps/*\nextra: *globs\n';
		await writeFile(targetPath, aliased);

		expect(keepExistingYamlKeys(targetPath, logger)(template)).toBe(aliased);
		expect(mockLogger.warn).toHaveBeenCalledOnce();
	});

	it('should return the template with a warning when the file does not parse', async () => {
		await writeFile(targetPath, '# managed-by-autotool\noverrides: [vite\n');

		expect(keepExistingYamlKeys(targetPath, logger)(template)).toBe(template);
		expect(mockLogger.warn).toHaveBeenCalledOnce();
	});

	it('should return the template with a warning when the file cannot be read', async () => {
		await mkdir(targetPath);

		expect(keepExistingYamlKeys(targetPath, logger)(template)).toBe(template);
		expect(mockLogger.warn).toHaveBeenCalledOnce();
	});

	it('should keep the keys of the pnpm-workspace.yaml of the workspace root through the plugin', async () => {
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
