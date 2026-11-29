import { existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const isExistingFile = (path: string): boolean => {
	try {
		return statSync(path).isFile();
	} catch {
		return false;
	}
};

export const findNearestFile = (
	fileName: string,
	relativeTo: string = process.cwd(),
): string | undefined => {
	let currentPath = resolve(relativeTo);

	if (isExistingFile(currentPath)) {
		currentPath = dirname(currentPath);
	}

	for (;;) {
		if (existsSync(join(currentPath, fileName))) {
			return currentPath;
		}

		const parentPath = dirname(currentPath);

		if (parentPath === currentPath) {
			break;
		}

		currentPath = parentPath;
	}

	return undefined;
};
