import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

// The bridge (codeaf pwa) serves dist/ and the WebSocket from one origin.
// In dev, Vite proxies /ws and /api to a bridge running on localhost:8443.
const bridge = process.env.CODEAF_BRIDGE ?? 'http://127.0.0.1:8443';

export default defineConfig({
	plugins: [
		react(),
		tailwindcss(),
		VitePWA({
			strategies: 'injectManifest',
			srcDir: 'src',
			filename: 'sw.ts',
			registerType: 'autoUpdate',
			injectRegister: false,
			manifest: {
				id: '/',
				name: 'CodeAF',
				short_name: 'CodeAF',
				description: 'Drive CodeAF coding sessions from your phone over Tailscale',
				display: 'standalone',
				orientation: 'portrait',
				start_url: '/',
				scope: '/',
				background_color: '#020617',
				theme_color: '#020617',
				icons: [
					{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
					{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
					{
						src: 'icons/maskable-512.png',
						sizes: '512x512',
						type: 'image/png',
						purpose: 'maskable',
					},
				],
			},
			injectManifest: {
				globPatterns: ['**/*.{js,css,html,svg,woff2}'],
			},
			devOptions: { enabled: false },
		}),
	],
	resolve: {
		alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
	},
	server: {
		// Keep changeOrigin off: the bridge checks that Origin matches Host on /ws.
		proxy: {
			'/ws': { target: bridge, ws: true },
			'/api': { target: bridge },
			'/healthz': { target: bridge },
		},
	},
	test: {
		environment: 'jsdom',
		setupFiles: ['./src/tests/setup.ts'],
		include: ['src/**/*.test.{ts,tsx}'],
		restoreMocks: true,
		coverage: {
			provider: 'v8',
			include: ['src/**/*.{ts,tsx}'],
			exclude: ['src/**/*.test.{ts,tsx}', 'src/tests/**', 'src/main.tsx', 'src/sw.ts'],
		},
	},
});
