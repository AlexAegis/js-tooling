import { describe, expect, it } from 'vitest';
import type { PackageArchetype } from './package-archetype.interface.js';
import {
	isNotSvelteOrReact,
	isReactArchetype,
	isReactFramework,
} from './react-archetype.function.js';

describe('isReactFramework', () => {
	it.each([
		['react', true],
		['remotion', true],
		['preact', false],
		['react-native', false],
		['svelte', false],
		[undefined, false],
	])('should classify the framework %j as React-based: %s', (framework, expected) => {
		expect(isReactFramework(framework)).toBe(expected);
	});
});

describe('React archetype selection', () => {
	it.each<[PackageArchetype | undefined, boolean, boolean]>([
		[undefined, false, false],
		[{}, false, true],
		[{ platform: 'web', language: 'ts' }, false, true],
		[{ platform: 'web', framework: 'vue', language: 'ts' }, false, true],
		[{ platform: 'node', language: 'ts' }, false, true],
		[{ platform: 'web', framework: 'svelte', language: 'ts' }, false, false],
		[{ platform: 'web', framework: 'sveltekit', language: 'ts' }, false, false],
		[{ platform: 'web', framework: 'react', language: 'ts' }, true, false],
		[{ platform: 'web', framework: 'remotion', language: 'ts' }, true, false],
		[{ platform: 'node', framework: 'react', language: 'ts' }, false, true],
		[{ platform: 'web', framework: 'react', language: 'js' }, false, true],
		[{ framework: 'react', language: 'ts' }, false, true],
	])(
		'should select the archetype %j as React: %s, as neither Svelte nor React: %s',
		(archetype, expectedReact, expectedNeither) => {
			expect(isReactArchetype(archetype)).toBe(expectedReact);
			expect(isNotSvelteOrReact(archetype)).toBe(expectedNeither);
		},
	);
});
