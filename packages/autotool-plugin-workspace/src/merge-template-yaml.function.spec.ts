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

	it('should return the template unchanged when the existing file has no key that the template lacks', () => {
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

	it('should keep a nested key of the existing file beside the keys of the template', () => {
		const existing = `# managed-by-autotool
# vitest needs vite 6 or later
overrides:
  vite: '^8.1.0'
`;

		const result = mergeTemplateYaml(template, existing);

		expect(result.kind).toBe('merged');
		expect(result.kind === 'merged' && result.keptKeyPaths).toEqual(['overrides.vite']);
		expect(result.kind === 'merged' && parse(result.content)).toEqual({
			packages: ['packages/*'],
			minimumReleaseAge: 480,
			allowBuilds: { esbuild: true, '@parcel/watcher': false },
			overrides: { '@types/node': '^24.19.2', vite: '^8.1.0' },
		});
	});

	it('should keep a top-level key of the existing file with its comment', () => {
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

	it('should keep the comment above the first key of a kept nested mapping', () => {
		const existing = `# managed-by-autotool
overrides:
  # vitest 4 needs vite 6 or later
  vite: ^8.1.0
`;

		const result = mergeTemplateYaml(template, existing);

		expect(result.content).toContain('  # vitest 4 needs vite 6 or later\n  vite: ^8.1.0\n');
	});

	it('should not copy the mark when the first key of the existing file is kept', () => {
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
		'should match the template key %s with the existing key %s by its text',
		(templateKey, existingKey) => {
			const keyTemplate = `# managed-by-autotool\noverrides:\n  ${templateKey}: b\n`;

			expect(mergeTemplateYaml(keyTemplate, `overrides:\n  ${existingKey}: a\n`)).toEqual({
				kind: 'template',
				content: keyTemplate,
			});
		},
	);

	it('should keep the text of the template when it keeps a key', () => {
		const existing = 'onlyBuiltDependencies:\n  - esbuild\n';

		const result = mergeTemplateYaml(template, existing);

		expect(result.kind === 'merged' && result.content.startsWith(template)).toBe(true);
	});

	it('should let the template win on a key that both define', () => {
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

	it('should report an existing file that does not parse and return the template', () => {
		const result = mergeTemplateYaml(template, 'overrides: [vite\n');

		expect(result.kind).toBe('unreadableExisting');
		expect(result.kind === 'unreadableExisting' && result.content).toBe(template);
	});

	it('should report an existing file that is not a mapping and return the template', () => {
		expect(mergeTemplateYaml(template, '- packages/*\n')).toEqual({
			kind: 'unreadableExisting',
			content: template,
			problem: 'not a YAML mapping',
		});
	});

	it('should return the existing file as it is when a kept alias points outside the kept keys', () => {
		const existing = `minimumReleaseAge: &age 0
extraAge: *age
`;

		const result = mergeTemplateYaml(template, existing);

		expect(result.kind).toBe('unmergeable');
		expect(result.content).toBe(existing);
	});

	it('should throw when the template is not a mapping', () => {
		expect(() => mergeTemplateYaml('- a\n', undefined)).toThrow(
			'template is not a YAML mapping',
		);
	});

	it('should keep the distributed template as it is when it keeps a key', () => {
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
