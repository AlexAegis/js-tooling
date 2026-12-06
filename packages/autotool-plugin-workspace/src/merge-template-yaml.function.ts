import { AUTOTOOL_MARK } from 'autotool-plugin';
import { isMap, isNode, isScalar, parseDocument, type Pair, type YAMLMap } from 'yaml';

export type TemplateYamlMergeResult =
	| { kind: 'template'; content: string }
	| { kind: 'merged'; content: string; keptKeyPaths: string[] }
	| { kind: 'invalidExisting'; content: string; reason: string }
	| { kind: 'unmergeable'; content: string; reason: string };

const keyName = (pair: Pair): string => String(isScalar(pair.key) ? pair.key.value : pair.key);

const findScalarKeyPair = (map: YAMLMap, name: string): Pair | undefined =>
	map.items.find((pair) => isScalar(pair.key) && keyName(pair) === name);

const attachCommentWithoutMark = (pair: Pair, map: YAMLMap): void => {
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

const mergeMissingPairs = (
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
			attachCommentWithoutMark(existingPair, existingMap);
			templateMap.items.push(existingPair);
			return path.join('.');
		}

		return isMap(templatePair.value) && isMap(existingPair.value)
			? mergeMissingPairs(templatePair.value, existingPair.value, path)
			: [];
	});

/**
 * Merges extra mapping keys from `existingContent` into `templateContent`
 * recursively. Template values take precedence on conflicting scalar keys unless
 * both values are mappings. Template comments are kept. Leading comments on
 * preserved keys are kept without `AUTOTOOL_MARK` lines.
 *
 * Result kinds:
 * - `template`: `existingContent` is missing, has no YAML content or adds no
 *   extra keys (`content` is `templateContent`).
 * - `merged`: extra keys merge into the template (`keptKeyPaths` lists their
 *   paths).
 * - `invalidExisting`: `existingContent` fails to parse or is not a YAML
 *   mapping (`content` is `templateContent`).
 * - `unmergeable`: merged YAML fails to serialize (for example, a preserved
 *   alias references a missing or reordered anchor). `content` is
 *   `existingContent` unchanged.
 */
export const mergeTemplateYaml = (
	templateContent: string,
	existingContent: string | undefined,
): TemplateYamlMergeResult => {
	const templateDocument = parseDocument(templateContent);
	if (templateDocument.errors.length > 0) {
		const details = templateDocument.errors.map((error) => error.message).join('; ');
		throw new Error(`Failed to parse template YAML: ${details}`);
	}
	if (!isMap(templateDocument.contents)) {
		throw new Error('Template YAML is not a mapping');
	}

	if (existingContent === undefined) {
		return { kind: 'template', content: templateContent };
	}

	const existingDocument = parseDocument(existingContent);
	if (existingDocument.errors.length > 0) {
		return {
			kind: 'invalidExisting',
			content: templateContent,
			reason: existingDocument.errors.map((error) => error.message).join('; '),
		};
	}

	if (existingDocument.contents === null) {
		return { kind: 'template', content: templateContent };
	}

	if (!isMap(existingDocument.contents)) {
		return {
			kind: 'invalidExisting',
			content: templateContent,
			reason: 'not a YAML mapping',
		};
	}

	const keptKeyPaths = mergeMissingPairs(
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
		return {
			kind: 'unmergeable',
			content: existingContent,
			reason: error instanceof Error ? error.message : String(error),
		};
	}
};
