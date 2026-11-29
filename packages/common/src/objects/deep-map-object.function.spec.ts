import { describe, expect, it } from 'vitest';
import { deepMapObject } from './deep-map-object.function.js';

describe('deepMapObject', () => {
	it('should map values deeply', () => {
		const original = {
			foo: 1,
			bar: 'hello',
			baz: 'hola',
			deeper: {
				zed: 'hello',
				zod: 'hola',
				yon: 2,
			},
		};

		const copyOfOriginal = structuredClone(original);

		const mappedObject = deepMapObject(original, (key, value) => {
			return typeof value === 'string' ? `${value} ${key.toString()}!` : value;
		});

		expect(original).toEqual(copyOfOriginal);
		expect(mappedObject).not.toBe(original);
		expect(mappedObject).toEqual({
			foo: 1,
			bar: 'hello bar!',
			baz: 'hola baz!',
			deeper: {
				zed: 'hello zed!',
				zod: 'hola zod!',
				yon: 2,
			},
		});
	});

	it('should delete keys where the returned values are undefined', () => {
		const original = {
			foo: 1,
			bar: 'hello',
			baz: 'hola',
			deeper: {
				zed: 'hello',
				zod: 'hola',
				yon: 2,
			},
		};

		const copyOfOriginal = structuredClone(original);

		const mappedObject = deepMapObject(original, (_key, value) => {
			return typeof value === 'string' ? undefined : value;
		});

		expect(original).toEqual(copyOfOriginal);
		expect(mappedObject).not.toBe(original);
		expect(mappedObject).toEqual({
			foo: 1,
			deeper: {
				yon: 2,
			},
		});
	});

	it('should preserve own __proto__ keys without mutating the prototype and ignore inherited keys', () => {
		const proto = { inherited: 'skip' };
		const original = Object.assign(Object.create(proto) as Record<string, unknown>, {
			a: 'one',
		});
		Object.defineProperty(original, '__proto__', {
			value: { nested: 'val' },
			writable: true,
			enumerable: true,
			configurable: true,
		});

		const mapped = deepMapObject(original, (_key, value) =>
			typeof value === 'string' ? value.toUpperCase() : value,
		);

		expect(Object.getPrototypeOf(mapped)).toBe(Object.prototype);
		expect('nested' in mapped).toBe(false);
		expect('inherited' in mapped).toBe(false);
		expect(Object.getOwnPropertyDescriptor(mapped, '__proto__')?.value).toEqual({
			nested: 'VAL',
		});
		expect(Object.getOwnPropertyDescriptor(mapped, 'a')?.value).toBe('ONE');
	});
});
