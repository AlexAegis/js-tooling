import { matchRegExp } from '@alexaegis/predicate';
import type { PackageArchetype } from './package-archetype.interface.js';

/**
 * The frameworks that render with React and compile JSX through `react/jsx-runtime`
 */
export const reactFrameworkPattern = /^(react|remotion)$/;

export const isReactFramework = matchRegExp(reactFrameworkPattern);

/**
 * The archetypes that get the React setup: a TypeScript web package with a
 * React-based framework
 */
export const isReactArchetype = (archetype?: PackageArchetype | null): boolean =>
	archetype?.platform === 'web' &&
	archetype.language === 'ts' &&
	isReactFramework(archetype.framework);

/**
 * The archetypes that get neither the Svelte nor the React setup. A missing
 * archetype matches nothing, like an object matcher on the archetype field.
 */
export const isNotSvelteOrReact = (archetype?: PackageArchetype | null): boolean =>
	!!archetype && !(archetype.framework ?? '').includes('svelte') && !isReactArchetype(archetype);
