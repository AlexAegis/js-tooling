import type { NormalizedAutotoolPluginOptions, Transformer } from 'autotool-plugin';
import { readFileSync } from 'node:fs';
import { mergeTemplateYaml } from './merge-template-yaml.function.js';

type PluginLogger = NormalizedAutotoolPluginOptions['logger'];

const readExistingFile = (path: string, logger: PluginLogger): string | undefined => {
	try {
		return readFileSync(path, { encoding: 'utf8' });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
			logger.warn(`${path} could not be read, no key kept:`, error);
		}
		return undefined;
	}
};

/**
 * Keeps the mapping keys of the file at `targetPath` that the distributed
 * template lacks, as `mergeTemplateYaml` describes.
 */
export const keepExistingYamlKeys =
	(targetPath: string, logger: PluginLogger): Transformer =>
	(templateContent) => {
		const result = mergeTemplateYaml(templateContent, readExistingFile(targetPath, logger));

		switch (result.kind) {
			case 'template': {
				break;
			}
			case 'merged': {
				logger.info(
					`${targetPath} keeps keys that the template lacks: ${result.keptKeyPaths.join(', ')}`,
				);
				break;
			}
			case 'unreadableExisting': {
				logger.warn(
					`${targetPath} replaced with the template, no key kept: ${result.problem}`,
				);
				break;
			}
			case 'unmergeable': {
				logger.warn(`${targetPath} left unchanged: ${result.problem}`);
				break;
			}
		}

		return result.content;
	};
