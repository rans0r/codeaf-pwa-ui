import { afterEach, describe, expect, it, vi } from 'vitest';

import { browserPorts, wakeOnReturn } from './browser';
import type { Session } from './session';

afterEach(() => {
	vi.unstubAllGlobals();
	window.localStorage.clear();
});

describe('wakeOnReturn', () => {
	it('wakes the session when the app is shown again or the network returns', () => {
		const wake = vi.fn();
		const stop = wakeOnReturn({ wake } as unknown as Session);
		Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
		document.dispatchEvent(new Event('visibilitychange'));
		expect(wake).not.toHaveBeenCalled();
		Object.defineProperty(document, 'visibilityState', {
			value: 'visible',
			configurable: true,
		});
		document.dispatchEvent(new Event('visibilitychange'));
		window.dispatchEvent(new Event('online'));
		window.dispatchEvent(new Event('pageshow'));
		expect(wake).toHaveBeenCalledTimes(3);
		stop();
		window.dispatchEvent(new Event('online'));
		expect(wake).toHaveBeenCalledTimes(3);
	});
});

describe('browserPorts', () => {
	it('opens the socket on the page own host and passes text frames on', () => {
		interface Fake extends EventTarget {
			url: string;
			sent: string[];
			closed: boolean;
		}
		const sockets: Fake[] = [];
		class FakeSocket {
			constructor(url: string) {
				const socket: Fake = Object.assign(new EventTarget(), {
					url,
					sent: [] as string[],
					closed: false,
					send: (data: string) => {
						socket.sent.push(data);
					},
					close: () => {
						socket.closed = true;
					},
				});
				sockets.push(socket);
				// A constructor that returns its own object stands in for WebSocket.
				return socket;
			}
		}
		vi.stubGlobal('WebSocket', FakeSocket);
		const message = vi.fn();
		const close = vi.fn();
		const link = browserPorts.connect({ open: vi.fn(), message, close });
		const socket = sockets[0];
		expect(socket?.url).toBe(`ws://${window.location.host}/ws`);
		socket?.dispatchEvent(new MessageEvent('message', { data: '{"type":"pong"}' }));
		socket?.dispatchEvent(new MessageEvent('message', { data: new Blob() }));
		expect(message).toHaveBeenCalledExactlyOnceWith('{"type":"pong"}');
		link.send('hi');
		link.close();
		expect(socket?.sent).toEqual(['hi']);
		expect(socket?.closed).toBe(true);
		socket?.dispatchEvent(new Event('close'));
		expect(close).toHaveBeenCalledOnce();
	});

	it('remembers the project, and copes when storage is refused', () => {
		expect(browserPorts.remembered()).toBeUndefined();
		browserPorts.remember('/w/a');
		expect(browserPorts.remembered()).toBe('/w/a');
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('denied');
		});
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('denied');
		});
		expect(browserPorts.remembered()).toBeUndefined();
		expect(() => {
			browserPorts.remember('/w/b');
		}).not.toThrow();
	});

	it('cancels a timer', () => {
		vi.useFakeTimers();
		const run = vi.fn();
		const cancel = browserPorts.setTimer(run, 100);
		cancel();
		vi.advanceTimersByTime(200);
		browserPorts.setTimer(run, 100);
		vi.advanceTimersByTime(200);
		vi.useRealTimers();
		expect(run).toHaveBeenCalledOnce();
	});
});
