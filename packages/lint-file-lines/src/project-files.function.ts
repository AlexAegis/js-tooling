import { closeSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';

const SKIPPED_FOLDERS = new Set(['.git', 'node_modules']);
const CACHE_FOLDER_MARKER = 'CACHEDIR.TAG';
const UNAVAILABLE_ERROR_CODES = new Set(['EACCES', 'ENOENT', 'EPERM']);

const readUnlessUnavailable = <T>(read: () => T, fallback: T): T => {
	try {
		return read();
	} catch (error) {
		if (
			error instanceof Error &&
			'code' in error &&
			UNAVAILABLE_ERROR_CODES.has(String(error.code))
		) {
			return fallback;
		}
		throw error;
	}
};

export const listProjectFiles = (folder: string): string[] => {
	const entries = readUnlessUnavailable(() => readdirSync(folder, { withFileTypes: true }), []);
	const isCacheFolder = entries.some((entry) => entry.name === CACHE_FOLDER_MARKER);
	return entries.flatMap((entry) => {
		if (isCacheFolder && entry.name !== '.gitignore') {
			return [];
		}
		const path = join(folder, entry.name);
		if (entry.isDirectory()) {
			return SKIPPED_FOLDERS.has(entry.name) ? [] : listProjectFiles(path);
		}
		return entry.isFile() ? path : [];
	});
};

/**
 * Also true for a file that cannot be read, so that ESLint reports it unless it
 * is ignored.
 */
export const startsWithShebang = (path: string): boolean =>
	readUnlessUnavailable(() => {
		const file = openSync(path, 'r');
		try {
			const start = Buffer.alloc(2);
			readSync(file, start);
			return start.toString() === '#!';
		} finally {
			closeSync(file);
		}
	}, true);
