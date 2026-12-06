import { AUTOTOOL_MARK } from 'autotool-plugin';
import { isMap, isNode, isScalar, parseDocument, type Pair, type YAMLMap } from 'yaml';

export type TemplateYamlMergeResult =
	| { kind: 'template'; content: string }
	| { kind: 'merged'; content: string; keptKeyPaths: string[] }
	| { kind: 'unreadableExisting'; content: string; problem: string }
	| { kind: 'unmergeable'; content: string; problem: string };

const keyName = (pair: Pair): string => String(isScalar(pair.key) ? pair.key.value : pair.key);

const findScalarKeyPair = (map: YAMLMap, name: string): Pair | undefined =>
	map.items.find((pair) => isScalar(pair.key) && keyName(pair) === name);

const takeCommentAbove = (pair: Pair, map: YAMLMap): void => {
	if (!isNode(pair.key)) {
		return;
	}
	const isFirstPair = map.items[0] === pair;
	const comment = [isFirstPair ? map.commentBefore : undefined, pair.key.commentBefore]
		.filter((part) => typeof part === 'string')
		.join('\n')
		.split('\n')
		.filter((line) => line.trim() !== AUTOTOOL_MARK)
		.join('\n');

	if (comment === '') {
		delete pair.key.commentBefore;
	} else {
		pair.key.commentBefore = comment;
	}
};

const addPairsMissingFromTemplate = (
	templateMap: YAMLMap,
	existingMap: YAMLMap,
	parentPath: string[],
): string[] =>
	existingMap.items.flatMap((existingPair) => {
		const path = [...parentPath, keyName(existingPair)];
		const templatePair = isScalar(existingPair.key)
			? findScalarKeyPair(templateMap, keyName(existingPair))
			: undefined;

		if (!templatePair) {
			takeCommentAbove(existingPair, existingMap);
			templateMap.items.push(existingPair);
			return path.join('.');
		}

		return isMap(templatePair.value) && isMap(existingPair.value)
			? addPairsMissingFromTemplate(templatePair.value, existingPair.value, path)
			: [];
	});

/**
 * Returns the template with every mapping key of the existing file that the
 * template lacks, at any depth. On a key that both define, the template value
 * wins. When both values are mappings, they merge by the same rules. The
 * comments of the template stay, and so does the comment above each kept key,
 * without the mark.
 *
 * - No existing file, or one without content: the template, as `template`.
 * - An existing file that does not parse, or whose content is not a mapping:
 *   the template, as `unreadableExisting`.
 * - Kept keys that cannot be written, such as an alias whose anchor is not
 *   kept or now comes after it: the existing file as it is, as `unmergeable`.
 */
export const mergeTemplateYaml = (
	templateContent: string,
	existingContent: string | undefined,
): TemplateYamlMergeResult => {
	const templateDocument = parseDocument(templateContent);
	if (templateDocument.errors.length > 0 || !isMap(templateDocument.contents)) {
		throw new Error('template is not a YAML mapping');
	}

	if (existingContent === undefined) {
		return { kind: 'template', content: templateContent };
	}

	const existingDocument = parseDocument(existingContent);
	if (existingDocument.errors.length > 0) {
		return {
			kind: 'unreadableExisting',
			content: templateContent,
			problem: existingDocument.errors.map((error) => error.message).join('; '),
		};
	}

	if (existingDocument.contents === null) {
		return { kind: 'template', content: templateContent };
	}

	if (!isMap(existingDocument.contents)) {
		return {
			kind: 'unreadableExisting',
			content: templateContent,
			problem: 'not a YAML mapping',
		};
	}

	const keptKeyPaths = addPairsMissingFromTemplate(
		templateDocument.contents,
		existingDocument.contents,
		[],
	);
	if (keptKeyPaths.length === 0) {
		return { kind: 'template', content: templateContent };
	}

	try {
		return {
			kind: 'merged',
			content: templateDocument.toString({ lineWidth: 0 }),
			keptKeyPaths,
		};
	} catch (error) {
		return { kind: 'unmergeable', content: existingContent, problem: String(error) };
	}
};
