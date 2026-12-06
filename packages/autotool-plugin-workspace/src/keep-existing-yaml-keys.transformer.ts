import type { NormalizedAutotoolPluginOptions, Transformer } from 'autotool-plugin';
import { readFileSync } from 'node:fs';
import { mergeTemplateYaml } from './merge-template-yaml.function.js';

type PluginLogger = NormalizedAutotoolPluginOptions['logger'];

const readExistingFile = (path: string, logger: PluginLogger): string | undefined => {
	try {
		return readFileSync(path, { encoding: 'utf8' });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
			logger.warn(`Failed to read ${path} (overwriting with template):`, error);
		}
		return undefined;
	}
};

/**
 * Creates a `fileCopy` transformer that preserves extra YAML mapping keys from
 * the existing file at `targetPath` when applying a template.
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
					`Preserving extra keys in ${targetPath}: ${result.keptKeyPaths.join(', ')}`,
				);
				break;
			}
			case 'invalidExisting': {
				logger.warn(`Overwriting ${targetPath} with template: ${result.reason}`);
				break;
			}
			case 'unmergeable': {
				logger.warn(`Leaving ${targetPath} unchanged: ${result.reason}`);
				break;
			}
		}

		return result.content;
	};
