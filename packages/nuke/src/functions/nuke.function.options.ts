import {
	normalizeDryOption,
	normalizeForceOption,
	type Defined,
	type DryOption,
	type ForceOption,
	type NormalizedDryOption,
	type NormalizedForceOption,
} from '@alexaegis/common';
import {
	normalizeLoggerOption,
	type LoggerOption,
	type NormalizedLoggerOption,
} from '@alexaegis/logging';
import {
	normalizeCollectWorkspacePackagesOptions,
	type CollectWorkspacePackagesOptions,
	type NormalizedCollectWorkspacePackagesOptions,
} from '@alexaegis/workspace-tools';

export const LOCKFILE_NUKE_LIST: string[] = ['package-lock.json', 'pnpm-lock.yaml'];

export const DEFAULT_NUKE_LIST: string[] = [
	'.cache',
	'node_modules',
	'dist',
	'.turbo',
	'coverage',
	...LOCKFILE_NUKE_LIST,
	'typedoc',
	'.svelte-kit',
];

export const DEFAULT_NUKE_GLOBS: string[] = [
	'./vite.config.ts.timestamp*',
	'./vitest.config.ts.timestamp*',
];

export interface NukeOptionsOnly {
	/**
	 * Don't remove `node_modules` directories
	 *
	 * @defaultValue false
	 */
	skipNodeModules?: boolean;

	/**
	 * A list of relative paths this script will remove in every package
	 * in the workspace. If you define this, the defaults are not applied.
	 *
	 * If you only wish to extend it use the `nukeMore` field and leave this one alone.
	 *
	 * @defaultValue DEFAULT_NUKE_LIST
	 */
	nukeList?: string[] | undefined;

	/**
	 * Globs to also remove.
	 *
	 * If you only wish to extend it use the `nukeMoreGlobs` field and leave this one alone.
	 *
	 * @defaultValue DEFAULT_NUKE_GLOBS
	 */
	nukeGlobs?: string[] | undefined;

	/**
	 * Additional globs to nuke if you don't want to overwrite the default ones
	 *
	 * @defaultValue undefined
	 */
	nukeMoreGlobs?: string[] | undefined;

	/**
	 * These will be nuked too. Same role as `nukeList` but defining this
	 * won't get rid of the built in nukelist
	 *
	 * @defaultValue []
	 */
	nukeMore?: string[] | undefined;

	/**
	 * If it shouldn't nuke a specific package, add its path, relative path, or name here.
	 *
	 * @defaultValue []
	 */
	dontNukeIn?: (string | RegExp)[] | undefined;
}

export type NukeOptions = NukeOptionsOnly &
	DryOption &
	ForceOption &
	CollectWorkspacePackagesOptions &
	LoggerOption;

export type NormalizedNukeOptions = Defined<NukeOptionsOnly> &
	NormalizedDryOption &
	NormalizedForceOption &
	NormalizedCollectWorkspacePackagesOptions &
	NormalizedLoggerOption;

export const normalizeNukeOptions = (options?: NukeOptions): NormalizedNukeOptions => {
	return {
		...normalizeCollectWorkspacePackagesOptions(options),
		...normalizeDryOption(options),
		...normalizeForceOption(options),
		...normalizeLoggerOption(options),
		skipNodeModules: options?.skipNodeModules ?? false,
		nukeList: options?.nukeList ?? DEFAULT_NUKE_LIST,
		nukeGlobs: options?.nukeGlobs ?? DEFAULT_NUKE_GLOBS,
		nukeMoreGlobs: options?.nukeMoreGlobs ?? [],
		nukeMore: options?.nukeMore ?? [],
		dontNukeIn: options?.dontNukeIn ?? [],
	};
};
