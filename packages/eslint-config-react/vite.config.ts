// autotool:not-managed

import { defineViteLibConfig } from '@alexaegis/vite';
import { defineConfig, mergeConfig } from 'vite';
import dts from 'vite-plugin-dts';

export default mergeConfig(
	defineViteLibConfig({ formats: ['es'] }),
	defineConfig({
		plugins: [
			...(process.env['BUILD_REASON'] === 'publish'
				? [
						dts({
							entryRoot: 'src',
							include: ['src'],
							exclude: [
								'src/**/*.{spec,test}.?(c|m)[jt]s?(x)',
								'src/**/__tests__/**',
								'src/**/__mocks__/**',
							],
						}),
					]
				: []),
		],
	}),
);
