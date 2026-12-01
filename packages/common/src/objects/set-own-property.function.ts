export const setOwnProperty = (target: object, key: string, value: unknown): void => {
	Object.defineProperty(target, key, {
		value,
		writable: true,
		enumerable: true,
		configurable: true,
	});
};
