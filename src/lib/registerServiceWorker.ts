import { registerSW } from 'virtual:pwa-register';

/**
 * Registers the service worker in production builds. With `autoUpdate`, a new
 * build takes control and the page reloads once, so it never runs old code
 * against new assets.
 */
export const registerServiceWorker = (): void => {
	if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
	void registerSW({ immediate: true });
};
