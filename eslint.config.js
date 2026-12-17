import { skysa } from '@skysa/eslint-config';
import globals from 'globals';

export default skysa({
	root: import.meta.dirname,
	ignores: ['dev-dist/**'],
	react: { files: ['src/**/*.ts', 'src/**/*.tsx'], version: '19.3.0' },
	hardening: {
		effects: {
			allow: ['src/lib/effects.ts'],
			hint: 'Use the hooks in src/lib/effects.ts.',
		},
		timers: {
			allow: ['src/lib/timers.ts'],
			hint: 'Use src/lib/timers.ts.',
		},
	},
	blocks: [
		{
			// The service worker runs in its own global scope, with no DOM.
			files: ['src/sw.ts'],
			languageOptions: { globals: globals.serviceworker },
		},
		{
			// Tests use the doubles in src/tests; code that ships still may not.
			files: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
			rules: { '@typescript-eslint/no-restricted-imports': 'off' },
		},
		{
			// Build config runs in Node.
			files: ['*.config.ts', '*.config.js'],
			languageOptions: { globals: globals.node },
		},
	],
});
