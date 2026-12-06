import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { mergeTemplateYaml } from './merge-template-yaml.function.js';

const template = `# managed-by-autotool
packages:
  - packages/*

# keep the delay short
minimumReleaseAge: 480

allowBuilds:
  esbuild: true
  '@parcel/watcher': false

overrides:
  '@types/node': ^24.19.2
`;

describe('mergeTemplateYaml', () => {
	it('should return the template unchanged when there is no existing file', () => {
		expect(mergeTemplateYaml(template, undefined)).toEqual({
			kind: 'template',
			content: template,
		});
	});

	it('should return the template unchanged when the existing file has no extra keys', () => {
		const existing = `packages:
  - apps/*
minimumReleaseAge: 0
allowBuilds:
  esbuild: false
`;

		expect(mergeTemplateYaml(template, existing)).toEqual({
			kind: 'template',
			content: template,
		});
	});

	it('should return the template unchanged when the existing file is empty', () => {
		expect(mergeTemplateYaml(template, '')).toEqual({ kind: 'template', content: template });
	});

	it('should merge nested extra keys into existing template mappings', () => {
		const existing = `# managed-by-autotool
# vitest needs vite 6 or later
overrides:
  vite: '^8.1.0'
`;

		const result = mergeTemplateYaml(template, existing);

		expect(result.kind).toBe('merged');
		expect(result.kind === 'merged' && result.keptKeyPaths).toEqual(['overrides.vite']);
		expect(result.kind === 'merged' && result.content).not.toContain(
			'vitest needs vite 6 or later',
		);
		expect(result.kind === 'merged' && result.content).toContain('# keep the delay short');
		expect(result.kind === 'merged' && parse(result.content)).toEqual({
			packages: ['packages/*'],
			minimumReleaseAge: 480,
			allowBuilds: { esbuild: true, '@parcel/watcher': false },
			overrides: { '@types/node': '^24.19.2', vite: '^8.1.0' },
		});
	});

	it('should preserve a top-level extra key and its leading comment', () => {
		const existing = `# managed-by-autotool
packages:
  - packages/*

# patched until upstream releases the fix
patchedDependencies:
  foo@1.0.0: patches/foo@1.0.0.patch
`;

		const result = mergeTemplateYaml(template, existing);

		expect(result.kind === 'merged' && result.keptKeyPaths).toEqual(['patchedDependencies']);
		expect(result.kind === 'merged' && result.content).toBe(
			`${template}
# patched until upstream releases the fix
patchedDependencies:
  foo@1.0.0: patches/foo@1.0.0.patch
`,
		);
	});

	it('should preserve the comment above the first key inside a merged nested mapping', () => {
		const existing = `# managed-by-autotool
overrides:
  # vitest 4 needs vite 6 or later
  vite: ^8.1.0
`;

		const result = mergeTemplateYaml(template, existing);

		expect(result.content).toContain('  # vitest 4 needs vite 6 or later\n  vite: ^8.1.0\n');
	});

	it('should strip the autotool marker comment when preserving the first top-level key', () => {
		const existing = `# managed-by-autotool
# notes on this workspace
catalog:
  react: ^19.0.0
packages:
  - packages/*
`;

		const result = mergeTemplateYaml(template, existing);

		expect(result.content.match(/managed-by-autotool/g)).toHaveLength(1);
		expect(result.content).toContain('# notes on this workspace\ncatalog:\n  react: ^19.0.0\n');
	});

	it.each([
		["'1'", '1'],
		['1', "'1'"],
	])(
		'should match template key %s with existing key %s by string value',
		(templateKey, existingKey) => {
			const keyTemplate = `# managed-by-autotool\noverrides:\n  ${templateKey}: b\n`;

			expect(mergeTemplateYaml(keyTemplate, `overrides:\n  ${existingKey}: a\n`)).toEqual({
				kind: 'template',
				content: keyTemplate,
			});
		},
	);

	it('should leave template formatting and comments intact when preserving extra keys', () => {
		const existing = 'onlyBuiltDependencies:\n  - esbuild\n';

		const result = mergeTemplateYaml(template, existing);

		expect(result.kind === 'merged' && result.content.startsWith(template)).toBe(true);
	});

	it('should prefer the template value when a key exists in both files', () => {
		const existing = `minimumReleaseAge: 0
packages:
  - apps/*
  - libs/*
overrides:
  '@types/node': ^22.0.0
  vite: ^8.1.0
`;

		const result = mergeTemplateYaml(template, existing);

		expect(result.kind === 'merged' && parse(result.content)).toMatchObject({
			minimumReleaseAge: 480,
			packages: ['packages/*'],
			overrides: { '@types/node': '^24.19.2', vite: '^8.1.0' },
		});
	});

	it('should return the template and report an error when the existing file fails to parse', () => {
		const result = mergeTemplateYaml(template, 'overrides: [vite\n');

		expect(result.kind).toBe('invalidExisting');
		expect(result.kind === 'invalidExisting' && result.content).toBe(template);
	});

	it('should return the template and report an error when the existing file is not a YAML mapping', () => {
		expect(mergeTemplateYaml(template, '- packages/*\n')).toEqual({
			kind: 'invalidExisting',
			content: template,
			reason: 'not a YAML mapping',
		});
	});

	it('should return the existing file unchanged when a preserved alias references a missing anchor', () => {
		const existing = `minimumReleaseAge: &age 0
extraAge: *age
`;

		const result = mergeTemplateYaml(template, existing);

		expect(result.kind).toBe('unmergeable');
		expect(result.content).toBe(existing);
		expect(result.kind === 'unmergeable' && result.reason).not.toMatch(/^Error:/);
	});

	it('should return the existing file unchanged when a preserved alias precedes its reordered anchor', () => {
		const existing = `shared: &shared
  foo: 1
overrides:
  vite: *shared
`;

		const result = mergeTemplateYaml(template, existing);

		expect(result.kind).toBe('unmergeable');
		expect(result.content).toBe(existing);
	});

	it('should preserve a non-scalar YAML key from the existing file', () => {
		const existing = '? [a, b]\n: 1\n';

		const result = mergeTemplateYaml(template, existing);

		expect(result.kind).toBe('merged');
		expect(result.kind === 'merged' && result.content).toContain('? [ a, b ]\n: 1\n');
	});

	it('should be idempotent across repeated merges', () => {
		const existing = `# managed-by-autotool
overrides:
  # vitest 4 needs vite 6 or later
  vite: ^8.1.0

# local patch
patchedDependencies:
  foo@1.0.0: patches/foo@1.0.0.patch
`;

		const first = mergeTemplateYaml(template, existing);
		const second = mergeTemplateYaml(template, first.content);

		expect(first.kind).toBe('merged');
		expect(second).toEqual(first);
	});

	it('should throw when the template fails to parse', () => {
		expect(() => mergeTemplateYaml('overrides: [vite\n', undefined)).toThrow(
			/^Failed to parse template YAML:/,
		);
	});

	it('should throw when the template is not a mapping', () => {
		expect(() => mergeTemplateYaml('- a\n', undefined)).toThrow(
			'Template YAML is not a mapping',
		);
	});

	it('should leave the distributed pnpm-workspace.yaml template unchanged when appending an extra key', () => {
		const distributedTemplate = readFileSync(
			join(import.meta.dirname, '..', 'static', 'pnpm-workspace.yaml'),
			'utf8',
		);

		const result = mergeTemplateYaml(distributedTemplate, 'extra: true\n');

		expect(result.kind === 'merged' && result.content).toBe(
			`${distributedTemplate}extra: true\n`,
		);
	});
});
