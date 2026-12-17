import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const skysa = JSON.parse(readFileSync(require.resolve('@skysa/eslint-config/prettier'), 'utf8'));

/** The Skysa settings, plus Tailwind class sorting. */
export default {
	...skysa,
	plugins: ['prettier-plugin-tailwindcss'],
	tailwindStylesheet: './src/index.css',
};
