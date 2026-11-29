import { describe, expect, it, vi } from 'vitest';
import { dropKeys } from './drop-keys.function.js';

describe('dropKeys', () => {
	it('should drop undefined by default', () => {
		const o = { foo: undefined };
		const result = dropKeys(o);
		expect(result).toBe(o); // Mutates
		expect(Object.hasOwn(result, 'foo')).toBeFalsy();
	});

	it('should drop whatever the matcher says should be dropped', () => {
		const o = { foo: undefined, bar: 1, zed: 'zed' };
		const result = dropKeys(o, (v) => typeof v === 'number');
		expect(result).toBe(o); // Mutates
		expect(Object.hasOwn(result, 'foo')).toBeTruthy();
		expect(Object.hasOwn(result, 'bar')).toBeFalsy();
		expect(Object.hasOwn(result, 'zed')).toBeTruthy();
	});

	it('should drop undefined by default in deeper objects too', () => {
		const o = { foo: undefined, bar: { zed: undefined } };
		const result = dropKeys(o);
		expect(result).toBe(o); // Mutates
		expect(Object.hasOwn(result, 'foo')).toBeFalsy();
		expect(Object.hasOwn(result, 'bar')).toBeTruthy();
		expect(Object.hasOwn(result.bar, 'zed')).toBeFalsy();
	});

	it('should ignore inherited enumerable keys and avoid recursing into Object.prototype', () => {
		const proto = { inherited: undefined as string | undefined };
		const o = Object.assign(Object.create(proto) as Record<string, unknown>, {
			own: undefined,
		});
		Object.defineProperty(o, '__proto__', {
			value: undefined,
			writable: true,
			enumerable: true,
			configurable: true,
		});

		const result = dropKeys(o);

		expect(Object.hasOwn(proto, 'inherited')).toBe(true);
		expect(Object.hasOwn(result, 'own')).toBe(false);
		expect(Object.hasOwn(result, '__proto__')).toBe(false);
	});

	it('should return null, undefined and primitive inputs unchanged without calling matcher', () => {
		const matcher = vi.fn(() => true);
		const missing: unknown = undefined;
		// eslint-disable-next-line unicorn/no-null -- tests null guard
		const nullInput: unknown = null;

		expect(dropKeys(missing, matcher)).toBeUndefined();
		expect(dropKeys(nullInput, matcher)).toBeNull();
		expect(dropKeys('raw', matcher)).toBe('raw');
		expect(matcher).not.toHaveBeenCalled();
	});
});
