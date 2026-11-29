import { describe, expect, it } from 'vitest';
import { groupBy } from './group-by.function.js';

describe('groupBy', () => {
	it('should be able to group an array of things based on the keyer fn', () => {
		const elements = [1, 2, 3, 4];

		const grouped = groupBy(elements, (e) => (e % 2 === 0 ? 'even' : 'odd'));
		expect(grouped.odd).toEqual([1, 3]);
		expect(grouped.even).toEqual([2, 4]);
	});

	it('should return an empty object for an empty array', () => {
		expect(groupBy([], () => '')).toEqual({});
	});

	it('should handle Object.prototype property names as group keys', () => {
		const elements = [
			{ key: 'constructor', id: 1 },
			{ key: 'toString', id: 2 },
			{ key: '__proto__', id: 3 },
			{ key: 'constructor', id: 4 },
			{ key: '__proto__', id: 5 },
		];

		const grouped = groupBy(elements, (e) => e.key);

		expect(Object.getPrototypeOf(grouped)).toBe(Object.prototype);
		expect(Object.getOwnPropertyDescriptor(grouped, 'constructor')?.value).toEqual([
			{ key: 'constructor', id: 1 },
			{ key: 'constructor', id: 4 },
		]);
		expect(Object.getOwnPropertyDescriptor(grouped, 'toString')?.value).toEqual([
			{ key: 'toString', id: 2 },
		]);
		expect(Object.getOwnPropertyDescriptor(grouped, '__proto__')?.value).toEqual([
			{ key: '__proto__', id: 3 },
			{ key: '__proto__', id: 5 },
		]);
	});
});
