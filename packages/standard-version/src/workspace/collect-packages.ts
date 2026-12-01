import type { PackageJson, PnpmWorkspaceYaml, WorkspacePackage } from '@alexaegis/workspace-tools';
import { globSync } from 'glob';
import { load } from 'js-yaml';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const PACKAGE_JSON_NAME = 'package.json';

export const PACKAGE_JSON_DEPENDENCY_FIELDS = [
	'dependencies',
	'devDependencies',
	'optionalDependencies',
	'peerDependencies',
] as const;

/**
 * The functions found in this file are copied from @alexaegis/workspace-tools
 * to be a sync, non-esm (globby is only esm) variant that could be invoked
 * from a CJS based configuration file.
 *
 * ? Once standard-version/commit-and-version is migrated to ESM, this can be removed
 */
export const collectPackages = (
	cwd: string = process.cwd(),
): {
	workspacePackage: WorkspacePackage;
	subPackages: WorkspacePackage[];
} => {
	const workspaceRoot = getWorkspaceRoot(cwd);

	if (!workspaceRoot) {
		throw new Error('not in a workspace');
	}

	const pnpmWorkspace = load(
		readFileSync(join(workspaceRoot, 'pnpm-workspace.yaml'), { encoding: 'utf8' }),
	) as PnpmWorkspaceYaml;

	const workspacePackageJsonPath = join(workspaceRoot, PACKAGE_JSON_NAME);
	const workspacePackageJson = JSON.parse(
		readFileSync(workspacePackageJsonPath, { encoding: 'utf8' }),
	) as PackageJson;

	let workspaces = normalizePackageJsonWorkspacesField(workspacePackageJson.workspaces);

	if (pnpmWorkspace.packages) {
		workspaces = [...workspaces, ...pnpmWorkspace.packages];
	}

	const packagePaths = globSync(workspaces, {
		ignore: ['node_modules'],
		cwd: workspaceRoot,
		absolute: true,
	}).filter((path) => statSync(path).isDirectory());

	const workspacePackage: WorkspacePackage = {
		packageKind: 'root',
		packagePath: workspaceRoot,
		packageJson: workspacePackageJson,
		packageJsonPath: workspacePackageJsonPath,
		workspacePackagePatterns: workspaces,
		packagePathFromRootPackage: '.',
	};
	const subPackages: WorkspacePackage[] = packagePaths
		.map((packagePath) => {
			const packageJsonPath = join(packagePath, PACKAGE_JSON_NAME);
			try {
				return {
					packageKind: 'regular',
					packagePath,
					packageJsonPath,
					packageJson: JSON.parse(
						readFileSync(packageJsonPath, { encoding: 'utf8' }),
					) as PackageJson,
					packagePathFromRootPackage: relative(workspaceRoot, dirname(packageJsonPath)),
				};
			} catch {
				return undefined;
			}
		})
		.filter((pkg): pkg is WorkspacePackage => !!pkg);

	return { workspacePackage, subPackages };
};

const getWorkspaceRoot = (cwd: string = process.cwd()): string | undefined => {
	return collectPackageJsonPathsUpDirectoryTree(cwd)[0];
};

const collectPackageJsonPathsUpDirectoryTree = (cwd: string = process.cwd()): string[] => {
	return collectPackageJsonPathsUpDirectoryTreeInternal(resolve(cwd));
};

const collectPackageJsonPathsUpDirectoryTreeInternal = (
	cwd: string,
	collection: string[] = [],
): string[] => {
	if (existsSync(join(cwd, 'package.json'))) {
		collection.unshift(cwd);
	}

	const parentPath = dirname(cwd);
	return parentPath === cwd
		? collection
		: collectPackageJsonPathsUpDirectoryTreeInternal(parentPath, collection);
};

const normalizePackageJsonWorkspacesField = (
	packageJsonWorkspaces?: PackageJson['workspaces'],
): string[] => {
	if (Array.isArray(packageJsonWorkspaces)) {
		return packageJsonWorkspaces;
	}
	if (packageJsonWorkspaces) {
		return [
			...(packageJsonWorkspaces.packages ?? []),
			...(packageJsonWorkspaces.nohoist ?? []),
		];
	}
	return [];
};
