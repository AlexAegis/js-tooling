import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { findNearestFile } from './find-nearest-file.function.js';

const mockFiles = new Set([
	resolve('foo', 'package.json'),
	resolve('foo', 'bar', 'index.ts'),
	join('/foo', 'package.json'),
	join('/foo', 'bar', 'index.ts'),
	join('/', 'root-marker'),
]);

const mockExistingPaths = new Set([
	...mockFiles,
	resolve('foo'),
	resolve('foo', 'zed'),
	resolve('foo', 'bar'),
	join('/foo'),
	join('/foo', 'zed'),
	join('/foo', 'bar'),
]);

vi.mock('node:fs', () => {
	return {
		existsSync: vi.fn((path: string) => mockExistingPaths.has(path)),
		statSync: vi.fn((path: string) => {
			if (!mockExistingPaths.has(path)) {
				throw new Error('ENOENT');
			}
			return { isFile: () => mockFiles.has(path) };
		}),
	};
});

describe('findNearestFile', () => {
	const fileName = 'package.json';

	it('should find a file immediately in the search path', () => {
		expect(findNearestFile(fileName, 'foo')).toEqual(resolve('foo'));
	});

	it('should find a file a few folders out', () => {
		expect(findNearestFile(fileName, join('foo', 'bar', 'ger'))).toEqual(resolve('foo'));
	});

	it('should start from the parent directory when relativeTo points to a file', () => {
		expect(findNearestFile(fileName, join('/foo', 'bar', 'index.ts'))).toEqual(join('/foo'));
	});

	it('should be able to find files at the root too', () => {
		expect(findNearestFile('root-marker', join('/foo', 'bar'))).toEqual(join('/'));
	});

	it('should return nothing when there is nothing to find', () => {
		expect(findNearestFile('nonexistent', join('/foo', 'bar'))).toBeUndefined();
	});

	it('should terminate and return undefined for missing files from relative paths', () => {
		expect(findNearestFile('nonexistent', '.')).toBeUndefined();
		expect(findNearestFile('nonexistent', 'foo/bar')).toBeUndefined();
	});
});
