import type { Action, Frame, Repo } from '@/lib/protocol';
import { createSession, type LinkHandlers, type Ports } from '@/lib/session';

const repos: readonly Repo[] = [
	{ path: '/w/alpha', name: 'alpha', open: false },
	{ path: '/w/beta', name: 'beta', open: true },
];

export const hello = { type: 'hello', version: 1, login: 'david@', repos } as const;

/** A bridge on the other end of a fake socket, and a clock the test moves. */
export const bench = (remembered?: string, tag?: string) => {
	const links: { handlers: LinkHandlers; sent: Action[]; closed: boolean }[] = [];
	const timers: { at: number; run: () => void; live: boolean }[] = [];
	const saved: string[] = [];
	let now = 0;
	let failing = false;
	const ports: Ports = {
		connect: (handlers) => {
			if (failing) {
				failing = false;
				throw new Error('no sockets today');
			}
			const link = { handlers, sent: [] as Action[], closed: false };
			links.push(link);
			return {
				send: (data) => {
					link.sent.push(JSON.parse(data) as Action);
				},
				close: () => {
					link.closed = true;
				},
			};
		},
		setTimer: (run, ms) => {
			const timer = { at: now + ms, run, live: true };
			timers.push(timer);
			return () => {
				timer.live = false;
			};
		},
		remembered: () => remembered,
		remember: (repo) => {
			saved.push(repo);
		},
		tag,
	};
	const session = createSession(ports);
	const last = () => {
		const link = links.at(-1);
		if (link === undefined) {
			throw new Error('no link');
		}
		return link;
	};
	return {
		session,
		links,
		saved,
		last,
		say: (frame: Frame) => {
			last().handlers.message(JSON.stringify(frame));
		},
		sent: () => last().sent,
		/** The next socket fails to open. */
		failNext: () => {
			failing = true;
		},
		advance: (ms: number) => {
			now += ms;
			for (const timer of [...timers].sort((a, b) => a.at - b.at)) {
				if (timer.live && timer.at <= now) {
					timer.live = false;
					timer.run();
				}
			}
		},
	};
};
