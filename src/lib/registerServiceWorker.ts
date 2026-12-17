import { registerSW } from 'virtual:pwa-register';

/** Registers the service worker in production builds only. */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
    return;
  }
  registerSW({ immediate: true });
}
