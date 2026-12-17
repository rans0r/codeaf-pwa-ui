import { cell } from './cell';
import { fold, type Folded, startFold } from './fold';
import {
	type Action,
	type Event,
	type Frame,
	PROTOCOL_VERSION,
	type Question,
	type Repo,
	type Snapshot,
	type SubmitMode,
} from './protocol';

/**
 * One phone's link to the bridge: a WebSocket that comes back by itself, and
 * the conversation it keeps up to date. A dropped link reattaches where it
 * left off (the snapshot's epoch and the last seq folded), so the bridge sends
 * only what was missed.
 */

type Status = 'connecting' | 'online' | 'offline';

export interface SessionState {
	readonly status: Status;
	/** The tailnet login the bridge let in. */
	readonly login?: string | undefined;
	readonly repos: readonly Repo[];
	/** The project being shown. */
	readonly repo?: string | undefined;
	readonly folded?: Folded | undefined;
	/**
	 * Messages sent from this phone that have not yet opened a turn: a message
	 * sent while one runs waits for it to end. Each goes when its turn starts.
	 */
	readonly outbox: readonly string[];
	/** Something went wrong that no button is waiting to hear about. */
	readonly problem?: string | undefined;
	/** The bridge speaks a newer wire than this app was built for. */
	readonly outdated: boolean;
}

/** An open WebSocket, as far as a session needs one. */
export interface Link {
	readonly send: (data: string) => void;
	readonly close: () => void;
}

export interface LinkHandlers {
	readonly open: () => void;
	readonly message: (data: string) => void;
	readonly close: () => void;
}

export interface Ports {
	readonly connect: (handlers: LinkHandlers) => Link;
	readonly setTimer: (callback: () => void, ms: number) => () => void;
	/** The project shown last, so a reopened app goes back to it. */
	readonly remembered: () => string | undefined;
	readonly remember: (repo: string) => void;
}

export interface Session {
	readonly state: () => SessionState;
	readonly subscribe: (listener: () => void) => () => void;
	readonly submit: (text: string, mode: SubmitMode) => Promise<void>;
	readonly stop: () => Promise<void>;
	readonly answer: (question: Question, key: string) => Promise<void>;
	readonly take: () => Promise<void>;
	readonly choose: (repo: string) => void;
	/** The app came back to the screen or the network returned: check the link now. */
	readonly wake: () => void;
	readonly close: () => void;
}

/** Waits after a drop, doubling from the first to the last. */
const RETRY_FIRST = 500;
const RETRY_LAST = 15_000;

/** How often an idle link is checked, and how long a check waits for its pong. */
const HEARTBEAT = 25_000;
const PROBE = 5_000;

/** How long a new link may take to say hello before it is given up on. */
const HELLO = 10_000;

interface Waiter {
	readonly resolve: () => void;
	readonly reject: (error: Error) => void;
}

const noop = (): void => undefined;

/** How far back a fresh snapshot is searched for messages the outbox still holds. */
const OUTBOX_LOOKBACK = 40;

/** The list without the first copy of `text`. */
const without = (list: readonly string[], text: string | undefined): readonly string[] => {
	const at = list.indexOf(text ?? '');
	return at < 0 ? list : list.toSpliced(at, 1);
};

const pick = (
	repos: readonly Repo[],
	wanted: readonly (string | undefined)[]
): string | undefined =>
	wanted.find((path) => repos.some((repo) => repo.path === path)) ??
	repos.find((repo) => repo.open)?.path ??
	repos[0]?.path;

/** The attach that picks up where `folded` left off, or starts over. */
const attachFor = (repo: string, folded: Folded | undefined): Action => {
	const { epoch, seq } = folded?.snap ?? {};
	return epoch === undefined || seq === undefined
		? { type: 'session.attach', repo }
		: { type: 'session.attach', repo, epoch, last_seq: seq };
};

export const createSession = (ports: Ports): Session => {
	const current = cell<SessionState>({
		status: 'connecting',
		repos: [],
		outbox: [],
		outdated: false,
	});
	const listeners = new Set<() => void>();
	const waiters = new Map<string, Waiter>();
	const link = cell<Link | undefined>(undefined);
	const generation = cell(0);
	const refs = cell(0);
	const retries = cell(0);
	const chosen = cell<string | undefined>(undefined);
	const closed = cell(false);
	const cancelRetry = cell(noop);
	const cancelHeartbeat = cell(noop);
	const cancelProbe = cell(noop);
	/** Opening a link, which losing one calls before it is defined. */
	const reopen = cell(noop);

	const update = (change: Partial<SessionState>): void => {
		current.current = { ...current.current, ...change };
		listeners.forEach((listener) => {
			listener();
		});
	};

	const nextRef = (): string => {
		refs.current += 1;
		return `r${String(refs.current)}`;
	};

	const send = (action: Action): void => {
		link.current?.send(JSON.stringify(action));
	};

	/** Sends an action and settles when the bridge answers its ref. */
	const request = (action: Action): Promise<void> => {
		if (current.current.status !== 'online' || link.current === undefined) {
			return Promise.reject(new Error('Not connected to your workstation.'));
		}
		const ref = nextRef();
		return new Promise<void>((resolve, reject) => {
			waiters.set(ref, { resolve, reject });
			send({ ...action, ref });
		});
	};

	const settle = (ref: string | undefined, error?: Error): boolean => {
		const waiter = ref === undefined ? undefined : waiters.get(ref);
		if (ref === undefined || waiter === undefined) {
			return false;
		}
		waiters.delete(ref);
		if (error === undefined) {
			waiter.resolve();
			return true;
		}
		waiter.reject(error);
		return true;
	};

	const failAll = (message: string): void => {
		const pending = [...waiters.values()];
		waiters.clear();
		pending.forEach((waiter) => {
			waiter.reject(new Error(message));
		});
	};

	const attach = (repo: string): void => {
		const { folded } = current.current;
		const keep = current.current.repo === repo ? folded : undefined;
		if (keep === undefined) {
			update({ repo, folded: undefined, outbox: [] });
		}
		request(attachFor(repo, keep)).catch((error: unknown) => {
			if (current.current.repo === repo) {
				update({ problem: error instanceof Error ? error.message : String(error) });
			}
		});
	};

	const reattach = (): void => {
		const { repo } = current.current;
		if (repo !== undefined) {
			attach(repo);
		}
	};

	const probe = (): void => {
		cancelProbe.current();
		cancelProbe.current = ports.setTimer(drop, PROBE);
		send({ type: 'ping' });
	};

	const beat = (): void => {
		cancelHeartbeat.current();
		cancelHeartbeat.current = ports.setTimer(() => {
			probe();
			beat();
		}, HEARTBEAT);
	};

	const onSnapshot = (repo: string | undefined, snapshot: Snapshot): void => {
		if (repo !== undefined && repo !== current.current.repo) {
			return;
		}
		const said = new Set(
			snapshot.history
				.slice(-OUTBOX_LOOKBACK)
				.filter((entry) => entry.role === 'user')
				.map((entry) => entry.text)
		);
		update({
			folded: startFold(snapshot),
			outbox: current.current.outbox.filter((text) => !said.has(text)),
			problem: undefined,
		});
	};

	const onEvent = (repo: string | undefined, event: Event): void => {
		const { folded } = current.current;
		if (folded === undefined || (repo !== undefined && repo !== current.current.repo)) {
			return;
		}
		if (event.seq <= folded.snap.seq) {
			return;
		}
		if (event.seq !== folded.snap.seq + 1) {
			reattach();
			return;
		}
		update({
			folded: fold(folded, event),
			outbox:
				event.kind === 'said'
					? without(current.current.outbox, event.text)
					: current.current.outbox,
		});
	};

	const onError = (frame: Extract<Frame, Readonly<{ type: 'error' }>>): void => {
		const message = frame.message ?? 'The bridge refused that.';
		const answered = settle(frame.ref, new Error(message));
		if (frame.code === 'resync' || frame.code === 'engine_stopped') {
			reattach();
			return;
		}
		if (!answered) {
			update({ problem: message });
		}
	};

	const onHello = (frame: Extract<Frame, Readonly<{ type: 'hello' }>>): void => {
		retries.current = 0;
		cancelProbe.current();
		const repos = frame.repos ?? [];
		const repo = pick(repos, [chosen.current, current.current.repo, ports.remembered()]);
		update({
			status: 'online',
			login: frame.login,
			repos,
			outdated: frame.version > PROTOCOL_VERSION,
			problem: repo === undefined ? 'Your workstation offers no projects.' : undefined,
		});
		beat();
		if (repo !== undefined) {
			attach(repo);
		}
	};

	const receive = (data: string): void => {
		const frame = JSON.parse(data) as Frame;
		switch (frame.type) {
			case 'hello':
				onHello(frame);
				return;
			case 'state.snapshot':
				onSnapshot(frame.repo, frame.snapshot);
				settle(frame.ref);
				return;
			case 'event':
				onEvent(frame.repo, frame.event);
				return;
			case 'ack':
				settle(frame.ref);
				return;
			case 'error':
				onError(frame);
				return;
			case 'pong':
				cancelProbe.current();
				return;
		}
	};

	/** The link is gone: fail what waited on it and try again after a pause. */
	const lost = (): void => {
		link.current = undefined;
		generation.current += 1;
		cancelHeartbeat.current();
		cancelProbe.current();
		failAll('The connection dropped.');
		update({ status: 'offline' });
		if (closed.current) {
			return;
		}
		const wait = Math.min(RETRY_FIRST * 2 ** retries.current, RETRY_LAST);
		retries.current += 1;
		cancelRetry.current = ports.setTimer(reopen.current, wait);
	};

	/**
	 * Gives up on a link that stopped answering. A phone that slept can hold a
	 * socket that will never say it closed, so this does not wait for it to.
	 */
	const drop = (): void => {
		const gone = link.current;
		if (gone === undefined) {
			return;
		}
		lost();
		gone.close();
	};

	const open = (): void => {
		cancelRetry.current();
		generation.current += 1;
		const mine = generation.current;
		const live = (): boolean => mine === generation.current;
		update({ status: 'connecting' });
		cancelProbe.current();
		cancelProbe.current = ports.setTimer(drop, HELLO);
		link.current = ports.connect({
			open: noop,
			message: (data) => {
				if (live()) {
					receive(data);
				}
			},
			close: () => {
				if (live()) {
					lost();
				}
			},
		});
	};
	reopen.current = open;

	open();

	return {
		state: () => current.current,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		submit: (text, mode) => {
			const sent = request({ type: 'turn.submit', text, mode });
			if (current.current.status === 'online') {
				update({ outbox: [...current.current.outbox, text] });
			}
			return sent.catch((error: unknown) => {
				update({ outbox: without(current.current.outbox, text) });
				throw error;
			});
		},
		stop: () => request({ type: 'turn.cancel' }),
		answer: (question, key) =>
			request({
				type: 'question.answer',
				question_id: question.id,
				kind: question.kind,
				key,
			}),
		take: () => request({ type: 'keyboard.take' }),
		choose: (repo) => {
			chosen.current = repo;
			ports.remember(repo);
			if (current.current.status === 'online') {
				attach(repo);
			}
		},
		wake: () => {
			if (closed.current) {
				return;
			}
			if (link.current === undefined) {
				retries.current = 0;
				open();
				return;
			}
			if (current.current.status === 'online') {
				probe();
			}
		},
		close: () => {
			closed.current = true;
			cancelRetry.current();
			drop();
		},
	};
};
