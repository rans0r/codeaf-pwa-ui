import { clientsClaim } from 'workbox-core';
import {
	cleanupOutdatedCaches,
	createHandlerBoundToURL,
	precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope;

// Cache the app shell so it opens instantly, even when the tailnet is unreachable.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Serve index.html for client-side navigations, but never for bridge endpoints.
registerRoute(
	new NavigationRoute(createHandlerBoundToURL('index.html'), {
		denylist: [/^\/ws(\/|$)/, /^\/api(\/|$)/, /^\/healthz(\?|$)/],
	})
);

// registerType 'autoUpdate': take over at once; the page reloads on controllerchange.
void self.skipWaiting();
clientsClaim();
