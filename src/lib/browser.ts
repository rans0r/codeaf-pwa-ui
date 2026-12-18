import type { Link, LinkHandlers, Ports, Session } from './session';
import { setTimer } from './timers';

/** Where the bridge listens: the page's own host, which `tailscale serve` puts on the tailnet. */
const socketUrl = (place: Location): string =>
	`${place.protocol === 'https:' ? 'wss' : 'ws'}://${place.host}/ws`;

const REMEMBERED = 'codeaf.repo';

const connect = (handlers: LinkHandlers): Link => {
	const socket = new WebSocket(socketUrl(window.location));
	socket.addEventListener('open', handlers.open);
	socket.addEventListener('message', (message: MessageEvent<unknown>) => {
		if (typeof message.data === 'string') {
			handlers.message(message.data);
		}
	});
	socket.addEventListener('close', handlers.close);
	return {
		send: (data) => {
			socket.send(data);
		},
		close: () => {
			socket.close();
		},
	};
};

/**
 * A few random bytes that make this page's refs its own. getRandomValues,
 * unlike randomUUID, also works on a plain-http dev server.
 */
const randomTag = (): string =>
	Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) =>
		byte.toString(16).padStart(2, '0')
	).join('');

/** The session's ports in a browser: a real WebSocket, timers and local storage. */
export const browserPorts: Ports = {
	connect,
	tag: randomTag(),
	setTimer,
	remembered: () => {
		try {
			return window.localStorage.getItem(REMEMBERED) ?? undefined;
		} catch {
			return undefined;
		}
	},
	remember: (repo) => {
		try {
			window.localStorage.setItem(REMEMBERED, repo);
		} catch {
			// Private browsing: the choice lasts until the app closes.
		}
	},
};

/**
 * Wakes the session when the app comes back to the screen or the network
 * returns, which is when a phone's sleeping socket is most likely dead.
 */
export const wakeOnReturn = (session: Session): (() => void) => {
	const visible = (): void => {
		if (document.visibilityState === 'visible') {
			session.wake();
		}
	};
	document.addEventListener('visibilitychange', visible);
	window.addEventListener('online', session.wake);
	window.addEventListener('pageshow', session.wake);
	return () => {
		document.removeEventListener('visibilitychange', visible);
		window.removeEventListener('online', session.wake);
		window.removeEventListener('pageshow', session.wake);
	};
};
