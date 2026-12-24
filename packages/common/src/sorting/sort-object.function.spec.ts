import { describe, expect, it } from 'vitest';
import { compareRegExp, findMostSensibleMatch, sortObject } from './sort-object.function.js';

describe('reorderObject', () => {
	it('should be able to order simple objects in alphabetical order', () => {
		const from = {
			c: 'c',
			a: 'a',
			b: 'b',
		};

		const to = {
			a: 'a',
			b: 'b',
			c: 'c',
		};

		expect(JSON.stringify(sortObject(from), undefined, 2)).toEqual(
			JSON.stringify(to, undefined, 2),
		);
	});

	it('should be able to order an array', () => {
		const from = ['c', 'a', 'b'];

		const to = ['a', 'b', 'c'];

		expect(JSON.stringify(sortObject(from), undefined, 2)).toEqual(
			JSON.stringify(to, undefined, 2),
		);
	});

	it('should be able to order simple nested objects in alphabetical order', () => {
		const from = {
			c: 'c',
			a: 'a',
			b: {
				c: 'c',
				a: 'a',
				b: 'b',
			},
		};

		const to = {
			a: 'a',
			b: {
				a: 'a',
				b: 'b',
				c: 'c',
			},
			c: 'c',
		};

		expect(JSON.stringify(sortObject(from, []), undefined, 2)).toEqual(
			JSON.stringify(to, undefined, 2),
		);
	});

	it('should order flat objects based on an ordering preference', () => {
		const from = {
			c: 'c',
			a: 'a',
			b: 'b',
		};

		const to = {
			c: 'c',
			b: 'b',
			a: 'a',
		};

		expect(JSON.stringify(sortObject(from, ['c', 'b', 'a']), undefined, 2)).toEqual(
			JSON.stringify(to, undefined, 2),
		);
	});

	it('should order flat objects based on an ordering preference, filling gaps in alphabetical order', () => {
		const from = {
			d: 'd',
			g: 'g',
			a: 'a',
			b: 'b',
			f: 'f',
			c: 'c',
			e: 'e',
		};

		const to = {
			d: 'd',
			a: 'a',
			b: 'b',
			c: 'c',
			e: 'e',
			g: 'g',
			f: 'f',
		};

		expect(JSON.stringify(sortObject(from, ['d', '.*', 'f']), undefined, 2)).toEqual(
			JSON.stringify(to, undefined, 2),
		);
	});

	it('should order flat objects based on an ordering preference, not filling gaps if not allowed', () => {
		const from = {
			d: 'd',
			g: 'g',
			a: 'a',
			b: 'b',
			f: 'f',
			c: 'c',
			e: 'e',
		};

		const to = {
			d: 'd',
			f: 'f',
			a: 'a',
			b: 'b',
			c: 'c',
			e: 'e',
			g: 'g',
		};

		const result = JSON.stringify(sortObject(from, ['d', 'f']), undefined, 2);

		expect(result).toEqual(JSON.stringify(to, undefined, 2));
	});

	it('should order based on an ordering preference', () => {
		const from = {
			zed: 'zed',
			mode: 'mode',
			name: 'name',
			stuff: {
				c: ['b', 'a', 'c'],
				b: 'b',
				a: 'a',
				['prefixed:c']: 'prefixed:c',
				['prefixed:b']: 'prefixed:b',
				['prefixed:a']: 'prefixed:a',
			},
		};

		const to = {
			name: 'name',
			mode: 'mode',
			stuff: {
				['prefixed:a']: 'prefixed:a',
				['prefixed:b']: 'prefixed:b',
				['prefixed:c']: 'prefixed:c',
				a: 'a',
				b: 'b',
				c: ['a', 'b', 'c'],
			},
			zed: 'zed',
		};

		expect(
			JSON.stringify(
				sortObject(from, [
					'name',
					'mode',
					{ key: 'stuff', order: ['prefixed:.*', '.*'] },
					'.*',
				]),
				undefined,
				2,
			),
		).toEqual(JSON.stringify(to, undefined, 2));
	});

	it('should select a filling spot around hard values based on alphabetical order', () => {
		const from = {
			d: 'd',
			g: 'g',
			a: 'a',
			b: 'b',
			f: 'f',
			c: 'c',
			e: 'e',
		};

		const to = {
			a: 'a',
			b: 'b',
			c: 'c',
			d: 'd',
			f: 'f',
			e: 'e',
			g: 'g',
		};

		const result = JSON.stringify(sortObject(from, ['.*', 'd', 'f', '.*']), undefined, 2);
		expect(result).toEqual(JSON.stringify(to, undefined, 2));
	});

	it('should treat exact matches with a higher priority', () => {
		// Since everything in the ordering is turned into a regex, it could partially match with unintended keys.
		const from = {
			build: 'build',
			'other:build:bar': 'build bar',
			almond: 'almond',
		};

		const to = {
			build: 'build',
			almond: 'almond',
			'other:build:bar': 'build bar',
		};

		expect(JSON.stringify(sortObject(from, ['build', 'almond', '.*']), undefined, 2)).toEqual(
			JSON.stringify(to, undefined, 2),
		);
	});

	it('should order based on an ordering preference', () => {
		const from = {
			name: 'foo',
			exports: {
				'./readme': './readme.md',
				'./foo': {
					require: './dist/index.cjs',
					import: './dist/index.js',
					types: './dist/index.d.ts',
				},
				'.': {
					require: './dist/index.cjs',
					import: './dist/index.js',
					types: './dist/index.d.ts',
				},
			},
		};

		const to = {
			name: 'foo',
			exports: {
				'.': {
					types: './dist/index.d.ts',
					import: './dist/index.js',
					require: './dist/index.cjs',
				},
				'./foo': {
					types: './dist/index.d.ts',
					import: './dist/index.js',
					require: './dist/index.cjs',
				},
				'./readme': './readme.md',
			},
		};

		expect(
			JSON.stringify(
				sortObject(from, [
					'name',
					{ key: 'exports', order: [{ key: '.*', order: ['types', '.*'] }] },
				]),
				undefined,
				2,
			),
		).toEqual(JSON.stringify(to, undefined, 2));
	});

	it('should order based on an ordering preference using RegExp like strings', () => {
		const from = {
			'other-build': 'build other',
			'test:bar': 'test bar',
		};

		const to = {
			'test:bar': 'test bar',
			'other-build': 'build other',
		};

		expect(JSON.stringify(sortObject(from, ['^build.*', '^test.*']), undefined, 2)).toEqual(
			JSON.stringify(to, undefined, 2),
		);
	});

	it('should put a key first when only the first RegExp like string matches it', () => {
		expect(Object.keys(sortObject({ m: 3, a: 2, zed: 1 }, ['^z', 'a']))).toEqual([
			'zed',
			'a',
			'm',
		]);
	});

	it('should order subobjects even if they are not mentioned in detail', () => {
		const from = {
			zed: 'zed',
			mode: 'mode',
			name: 'name',
			stuff: {
				c: 'c',
				b: 'b',
				a: 'a',
			},
		};

		const to = {
			name: 'name',
			mode: 'mode',
			stuff: {
				a: 'a',
				b: 'b',
				c: 'c',
			},
			zed: 'zed',
		};

		expect(JSON.stringify(sortObject(from, ['name', 'mode', 'stuff']), undefined, 2)).toEqual(
			JSON.stringify(to, undefined, 2),
		);
	});

	describe('findMostSensibleMatch', () => {
		it('should find MostSensibleMatch', () => {
			const matchers = [/.*/, /b/, /.*/];
			expect(findMostSensibleMatch(matchers, 'a')).toEqual(0);
			expect(findMostSensibleMatch(matchers, 'b')).toEqual(1);
			expect(findMostSensibleMatch(matchers, 'c')).toEqual(2);
			expect(findMostSensibleMatch(matchers, 'd')).toEqual(2);
		});

		it('should handle keys with regex metacharacters without throwing', () => {
			const matchers = [/.*/, /m/, /.*/];
			expect(findMostSensibleMatch(matchers, 'foo(bar')).toEqual(0);
			expect(findMostSensibleMatch(matchers, 'a[0')).toEqual(0);
			expect(findMostSensibleMatch(matchers, 'z+1')).toEqual(2);
			expect(
				Object.keys(
					sortObject({ 'z+1': 1, 'a[0': 2, 'foo(bar)': 3, m: 4 }, ['.*', 'm', '.*']),
				),
			).toEqual(['a[0', 'foo(bar)', 'm', 'z+1']);
		});
	});

	it('should preserve length and contents of arrays of objects while sorting their keys', () => {
		const from = {
			items: [
				{ b: 2, a: 1 },
				{ d: 4, c: 3 },
				{ z: 6, y: 5 },
			],
		};

		const result = sortObject(from);
		expect(result.items).toHaveLength(3);
		expect(JSON.stringify(result)).toEqual(
			JSON.stringify({
				items: [
					{ a: 1, b: 2 },
					{ c: 3, d: 4 },
					{ y: 5, z: 6 },
				],
			}),
		);
	});

	it('should preserve duplicate primitive array elements and distinct types', () => {
		expect(sortObject(['b', 'a', 'a'])).toEqual(['a', 'a', 'b']);
		expect(sortObject([1, '1', 2, '1'])).toEqual([1, '1', '1', 2]);
	});

	it('should keep the order of arrays with a negated pattern', () => {
		const files = ['src', 'dist', '!src/**/*.spec.ts'];
		expect(sortObject(files)).toEqual(files);
		expect(sortObject(files, ['dist', 'src'])).toEqual(files);
		expect(sortObject({ files, keywords: ['b', 'a'] })).toEqual({
			files,
			keywords: ['a', 'b'],
		});
	});

	it('should sort arrays with a ! that does not start an entry', () => {
		expect(sortObject(['b!', 'a'])).toEqual(['a', 'b!']);
	});

	it('should return a copy of an array with a negated pattern', () => {
		const files = ['src', '!src/index.spec.ts'];
		expect(sortObject(files)).not.toBe(files);
	});

	it('should keep compareRegExp antisymmetric for all pairs', () => {
		const patterns = [/.*/, /a/, /b/, /^build/, /build/, /foo\(bar\)/];
		for (const a of patterns) {
			expect(compareRegExp(a, a)).toBe(0);
			for (const b of patterns) {
				expect(compareRegExp(a, b) + compareRegExp(b, a)).toBe(0);
			}
		}
	});

	it('should not mutate lastIndex on global or sticky regexes in compareRegExp', () => {
		const globalA = /a/g;
		const stickyB = /b/y;
		expect(compareRegExp(globalA, globalA)).toBe(0);
		expect(compareRegExp(globalA, globalA)).toBe(0);
		expect(compareRegExp(globalA, stickyB)).toBeLessThan(0);
		expect(compareRegExp(stickyB, globalA)).toBeGreaterThan(0);
		expect(globalA.lastIndex).toBe(0);
		expect(stickyB.lastIndex).toBe(0);
	});

	it('should order primitive arrays including null using sortPreferences', () => {
		expect(sortObject(['c', 'a', 'b'], ['b', 'c'])).toEqual(['b', 'c', 'a']);
		// eslint-disable-next-line unicorn/no-null -- tests null in primitive arrays
		expect(sortObject(['z', null, 'a'])).toEqual(['a', null, 'z']);
	});

	it('should preserve non-object and null elements in mixed arrays while sorting object keys', () => {
		// eslint-disable-next-line unicorn/no-null -- tests null handling in mixed arrays
		const input = [{ a: 1, b: 2 }, 'raw', null, undefined];
		const result = sortObject(input, ['b', 'a']);
		// eslint-disable-next-line unicorn/no-null -- expects null to stay null
		expect(result).toEqual([{ b: 2, a: 1 }, 'raw', null, undefined]);
		expect(JSON.stringify(result[0])).toBe(JSON.stringify({ b: 2, a: 1 }));
	});
});
