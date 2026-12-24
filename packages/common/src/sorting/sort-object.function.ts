import { isNotNullish } from '../objects/is-not-nullish.function.js';
import { compareByCodeUnit } from './compare-by-code-unit.function.js';
import type { DetailedObjectKeyOrder, ObjectKeyOrder } from './object-key-order.type.js';
import { measureRegExpSpecificity } from './regex-specificity.function.js';

type Primitive = string | number | boolean | bigint | symbol | null | undefined;

interface MatcherEntry {
	regex: RegExp;
	raw: string;
}

const isPrimitive = (value: unknown): value is Primitive =>
	value === null || (typeof value !== 'object' && typeof value !== 'function');

const isNegatedPattern = (value: Primitive): boolean =>
	typeof value === 'string' && value.startsWith('!');

const testRegexStateless = (regex: RegExp, value: string): boolean =>
	regex.global || regex.sticky
		? new RegExp(regex.source, regex.flags).test(value)
		: regex.test(value);

export const compareRegExp = (a: RegExp, b: RegExp): number => {
	const aMatchesB = testRegexStateless(a, b.source);
	const bMatchesA = testRegexStateless(b, a.source);
	return aMatchesB || bMatchesA ? 0 : compareByCodeUnit(a.source, b.source);
};

const compareMatcherEntries = (a: MatcherEntry, b: MatcherEntry): number => {
	const aMatchesB = testRegexStateless(a.regex, b.raw);
	const bMatchesA = testRegexStateless(b.regex, a.raw);
	return aMatchesB || bMatchesA ? 0 : compareByCodeUnit(a.raw, b.raw);
};

/**
 * Among multiple `matchers` like ['.*', 'b', '.*'], when trying to fit in
 * a `key`, which slot would maintain order the best? For example fitting
 * 'a' into the above matcher order, it should go to the left slot, but fitting
 * 'c' should make it go to the right slot.
 */
export const findMostSensibleMatch = (matchers: RegExp[], key: string): number => {
	const matcherIndices = matchers
		.map((matcher, i) => (testRegexStateless(matcher, key) ? i : undefined))
		.filter(isNotNullish);

	const keyEntry: MatcherEntry = {
		regex: new RegExp(RegExp.escape(key)),
		raw: key,
	};
	const entries: MatcherEntry[] = matchers.map((regex) => ({
		regex,
		raw: regex.source,
	}));

	const deviations = matcherIndices.map((matcherIndice) => {
		// eslint-disable-next-line @typescript-eslint/no-non-null-assertion
		const originalMatcher = matchers[matcherIndice]!;
		const matcherSpecificity = measureRegExpSpecificity(originalMatcher.source, key);
		const scenario = entries.with(matcherIndice, keyEntry).toSorted(compareMatcherEntries);
		const scenarioSortIndex = scenario.indexOf(keyEntry);
		const deviation = Math.abs(scenarioSortIndex - matcherIndice);

		return {
			deviation,
			originalMatcher,
			matcherIndice,
			matcherSpecificity,
		};
	});

	deviations.sort((a, b) =>
		a.deviation === b.deviation
			? a.matcherSpecificity === b.matcherSpecificity
				? a.matcherIndice === b.matcherIndice
					? compareByCodeUnit(a.originalMatcher.source, b.originalMatcher.source)
					: b.matcherIndice - a.matcherIndice
				: b.matcherSpecificity - a.matcherSpecificity
			: a.deviation - b.deviation,
	);

	return deviations[0]?.matcherIndice ?? -1;
};

const resolveKeyOrder = (
	key: string,
	plainLevelOrder: string[],
	regexpLevelOrder: RegExp[],
): number => {
	const plainIndex = plainLevelOrder.indexOf(key);
	if (plainIndex !== -1) {
		return plainIndex;
	}

	const regexpIndices = regexpLevelOrder
		.map((orderingRegExp, i) => (orderingRegExp.test(key) ? i : -1))
		.filter((index) => index > -1);

	return regexpIndices.length > 1
		? findMostSensibleMatch(regexpLevelOrder, key)
		: (regexpIndices[0] ?? Infinity);
};

/**
 * Creates a copy of an object with its keys ordered according to a
 * preferred ordering
 *
 * Arrays of primitives are sorted too, except those with a negated pattern,
 * like the `files` of a package.json, where a `!` entry only applies to the
 * entries before it.
 */
export const sortObject = <T extends object | unknown[]>(
	o: T,
	sortPreferences: ObjectKeyOrder = [],
): T => {
	const plainLevelOrder = sortPreferences.map((pref) =>
		typeof pref === 'object' ? pref.key : pref,
	);

	const regexpLevelOrder = plainLevelOrder.map((pref) => new RegExp(pref));

	if (Array.isArray(o)) {
		const arrayItems: unknown[] = o;
		if (!arrayItems.every(isPrimitive)) {
			return arrayItems.map((item) =>
				item !== null && typeof item === 'object'
					? sortObject(item, sortPreferences)
					: item,
			) as T;
		}

		if (arrayItems.some(isNegatedPattern)) {
			return [...arrayItems] as T;
		}

		return arrayItems
			.map<[Primitive, string, number]>((item) => {
				const key = String(item);
				return [item, key, resolveKeyOrder(key, plainLevelOrder, regexpLevelOrder)];
			})
			.toSorted(([aItem, ak, aOrder], [bItem, bk, bOrder]) => {
				if (aOrder !== bOrder && aOrder >= 0 && bOrder >= 0) {
					return aOrder - bOrder;
				}
				const keyComparison = compareByCodeUnit(ak, bk);
				return keyComparison === 0
					? compareByCodeUnit(typeof aItem, typeof bItem)
					: keyComparison;
			})
			.map(([item]) => item) as T;
	}

	const ordered = Object.entries(o)
		.map<[string, unknown, number]>(([key, value]) => {
			const order = resolveKeyOrder(key, plainLevelOrder, regexpLevelOrder);

			if (value !== undefined && value !== null && typeof value === 'object') {
				const subOrdering = sortPreferences
					.filter((pref): pref is DetailedObjectKeyOrder => typeof pref === 'object')
					.find((preference) => new RegExp(preference.key).test(key));
				return [key, sortObject(value, subOrdering?.order), order];
			}
			return [key, value, order];
		})
		.toSorted(([ak, _av, aOrder], [bk, _bv, bOrder]) => {
			return aOrder !== bOrder && aOrder >= 0 && bOrder >= 0
				? aOrder - bOrder
				: compareByCodeUnit(ak, bk);
		});

	return Object.fromEntries(ordered) as T;
};
