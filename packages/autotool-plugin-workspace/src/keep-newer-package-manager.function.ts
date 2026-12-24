import { gte, valid } from 'semver';

const PACKAGE_MANAGER = /^(?<name>[^@]+)@(?<version>.+)$/;

/**
 * Returns the `packageManager` that a workspace already declares when it names
 * the same package manager as the template in the same or a newer version,
 * otherwise the one of the template.
 */
export const keepNewerPackageManager = <T extends string>(
	template: T,
	declared: string | undefined,
): T => {
	const templateGroups = PACKAGE_MANAGER.exec(template)?.groups;
	const declaredGroups = PACKAGE_MANAGER.exec(declared ?? '')?.groups;
	const templateVersion = valid(templateGroups?.['version']);
	const declaredVersion = valid(declaredGroups?.['version']);

	return templateVersion &&
		declaredVersion &&
		templateGroups?.['name'] === declaredGroups?.['name'] &&
		gte(declaredVersion, templateVersion)
		? (declared as T)
		: template;
};
