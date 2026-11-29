import { compareByCodeUnit, dry } from '@alexaegis/common';
import {
	collectWorkspacePackages,
	getWorkspaceRoot,
	type WorkspacePackage,
} from '@alexaegis/workspace-tools';
import { globby } from 'globby';
import type { Stats } from 'node:fs';
import { lstat, realpath, rm } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import {
	LOCKFILE_NUKE_LIST,
	normalizeNukeOptions,
	type NukeOptions,
} from './nuke.function.options.ts';

const LOCKFILE_NAMES = new Set(LOCKFILE_NUKE_LIST);

interface NukeTarget {
	packagePath: string;
	targetPath: string;
}

interface VerifiedNukeTarget extends NukeTarget {
	isSymbolicLink: boolean;
}

const isSameOrInside = (rootPath: string, candidatePath: string): boolean => {
	const rel = relative(rootPath, candidatePath);
	return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
};

const isStrictlyInside = (rootPath: string, candidatePath: string): boolean => {
	const rel = relative(rootPath, candidatePath);
	return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
};

const testRegexStateless = (regex: RegExp, value: string): boolean =>
	regex.global || regex.sticky
		? new RegExp(regex.source, regex.flags).test(value)
		: regex.test(value);

const matchesDontNukeIn = (skip: string | RegExp, workspacePackage: WorkspacePackage): boolean => {
	const candidates = [
		workspacePackage.packagePath,
		workspacePackage.packagePathFromRootPackage,
		workspacePackage.packageJson.name,
	].filter(
		(candidate): candidate is string => typeof candidate === 'string' && candidate.length > 0,
	);

	return candidates.some((candidate) =>
		typeof skip === 'string' ? skip === candidate : testRegexStateless(skip, candidate),
	);
};

const getErrnoCode = (error: unknown): string | undefined =>
	typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
		? error.code
		: undefined;

/**
 * Removes a bunch of stuff from packages for cleaning.
 */
export const nuke = async (rawOptions?: NukeOptions): Promise<void> => {
	const options = normalizeNukeOptions(rawOptions);

	const allWorkspacePackages = await collectWorkspacePackages(options);
	const rootPackagePath =
		allWorkspacePackages.find((workspacePackage) => workspacePackage.packageKind === 'root')
			?.packagePath ?? getWorkspaceRoot(options);

	if (!rootPackagePath) {
		throw new Error('not in a workspace!');
	}

	const rawNukeList = [...options.nukeList, ...options.nukeMore];
	const nukeGlobs = [...options.nukeGlobs, ...options.nukeMoreGlobs];

	const nonSkippedWorkspacePackages = allWorkspacePackages.filter((workspacePackage) =>
		options.dontNukeIn.every((skip) => !matchesDontNukeIn(skip, workspacePackage)),
	);

	let invalidTargetCount = 0;

	const validateCandidate = (packagePath: string, candidate: string): NukeTarget | undefined => {
		const resolvedPackagePath = resolve(packagePath);
		const resolvedTarget = resolve(resolvedPackagePath, candidate);
		if (!isStrictlyInside(resolvedPackagePath, resolvedTarget)) {
			invalidTargetCount += 1;
			options.logger.error(
				`refusing to delete target outside or equal to package directory: ${candidate} (in ${resolvedPackagePath})`,
			);
			return undefined;
		}
		if (
			options.skipNodeModules &&
			relative(resolvedPackagePath, resolvedTarget).split(sep).includes('node_modules')
		) {
			return undefined;
		}
		return !options.force && LOCKFILE_NAMES.has(basename(resolvedTarget))
			? undefined
			: { packagePath: resolvedPackagePath, targetPath: resolvedTarget };
	};

	const packageFlatNukeTargets = nonSkippedWorkspacePackages.flatMap((workspacePackage) =>
		rawNukeList
			.map((toNuke) => validateCandidate(workspacePackage.packagePath, toNuke))
			.filter((target): target is NukeTarget => target !== undefined),
	);

	const packageGlobNukeTargets = await Promise.all(
		nonSkippedWorkspacePackages.map(async (packageDirectory) => {
			const paths = await globby(nukeGlobs, {
				cwd: packageDirectory.packagePath,
				dot: true,
				followSymbolicLinks: false,
				expandDirectories: false,
			});
			return paths
				.map((path) => validateCandidate(packageDirectory.packagePath, path))
				.filter((target): target is NukeTarget => target !== undefined);
		}),
	);

	const targetsByPath = new Map<string, NukeTarget>();
	for (const target of [...packageFlatNukeTargets, ...packageGlobNukeTargets.flat()]) {
		const existing = targetsByPath.get(target.targetPath);
		if (!existing || target.packagePath.length > existing.packagePath.length) {
			targetsByPath.set(target.targetPath, target);
		}
	}

	const sortedCandidates = targetsByPath
		.values()
		.toArray()
		.toSorted((a, b) => compareByCodeUnit(a.targetPath, b.targetPath));

	const realPackagePathCache = new Map<string, string>();
	const resolveRealPackagePath = async (packagePath: string): Promise<string> => {
		const cached = realPackagePathCache.get(packagePath);
		if (cached !== undefined) {
			return cached;
		}
		const resolved = await realpath(packagePath);
		realPackagePathCache.set(packagePath, resolved);
		return resolved;
	};

	const verifiedResults = await Promise.all(
		sortedCandidates.map(async (target): Promise<VerifiedNukeTarget | undefined> => {
			let targetStat: Stats;
			try {
				targetStat = await lstat(target.targetPath);
			} catch (error) {
				const code = getErrnoCode(error);
				if (code === 'ENOENT' || code === 'ENOTDIR') {
					return undefined;
				}
				invalidTargetCount += 1;
				options.logger.error(
					`failed to inspect ${relative(rootPackagePath, target.targetPath)}:`,
					error,
				);
				return undefined;
			}

			try {
				const realPackagePath = await resolveRealPackagePath(target.packagePath);
				const realParentDir = await realpath(dirname(target.targetPath));
				if (!isSameOrInside(realPackagePath, realParentDir)) {
					invalidTargetCount += 1;
					options.logger.error(
						`refusing to delete target escaping package via symlink: ${target.targetPath} (in ${target.packagePath})`,
					);
					return undefined;
				}
				if (!targetStat.isSymbolicLink()) {
					const realTargetPath = await realpath(target.targetPath);
					if (!isStrictlyInside(realPackagePath, realTargetPath)) {
						invalidTargetCount += 1;
						options.logger.error(
							`refusing to delete target outside package realpath: ${target.targetPath} (in ${target.packagePath})`,
						);
						return undefined;
					}
				}
			} catch (error) {
				const code = getErrnoCode(error);
				if (code === 'ENOENT' || code === 'ENOTDIR') {
					return undefined;
				}
				invalidTargetCount += 1;
				options.logger.error(
					`failed to verify realpath of ${relative(rootPackagePath, target.targetPath)}:`,
					error,
				);
				return undefined;
			}

			return {
				...target,
				isSymbolicLink: targetStat.isSymbolicLink(),
			};
		}),
	);

	const verifiedTargets = verifiedResults.filter(
		(target): target is VerifiedNukeTarget => target !== undefined,
	);

	const targetsToDelete: VerifiedNukeTarget[] = [];
	for (const target of verifiedTargets) {
		const coveredByAncestor = targetsToDelete.some(
			(kept) => !kept.isSymbolicLink && isStrictlyInside(kept.targetPath, target.targetPath),
		);
		if (!coveredByAncestor) {
			targetsToDelete.push(target);
		}
	}

	const dryRm = dry(options.dry, rm);

	const removalResults = await Promise.all(
		targetsToDelete.map(async (target): Promise<boolean> => {
			options.logger.warn('obliterating: ' + relative(rootPackagePath, target.targetPath));
			try {
				await dryRm(target.targetPath, { recursive: true });
				return true;
			} catch (error) {
				if (getErrnoCode(error) === 'ENOENT') {
					return true;
				}
				options.logger.error(
					`failed to delete ${relative(rootPackagePath, target.targetPath)}:`,
					error,
				);
				return false;
			}
		}),
	);

	if (invalidTargetCount > 0 || removalResults.includes(false)) {
		process.exitCode = 1;
	}
};
