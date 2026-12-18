import { cell } from './cell';
import { fold, type Folded, startFold } from './fold';
import { arrived, markUnsure, type Outbox, reconcile, withoutId } from './outbox';
import {
	type Action,
	type Decision,
	type Event,
	type Frame,
	PROTOCOL_VERSION,
	type Question,
	type Repo,
	type RewindPoint,
	type Snapshot,
	type SubmitMode,
} from './protocol';
import { createWaiters } from './waiters';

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
	/** Messages sent from this phone that have not opened a turn yet. */
	readonly outbox: Outbox;
	/** Something went wrong that no button is waiting to hear about. */
	readonly problem?: string | undefined;
	/** The bridge speaks a newer wire than this app was built for. */
	readonly outdated: boolean;
	/** A rewind went through and the snapshot it brings has not come yet: nothing to send to. */
	readonly rewound: boolean;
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
	/**
	 * Makes this phone's refs its own. A `said` event carries the ref of the
	 * send that produced it to every phone on the repo, so two phones counting
	 * from r1 would clear each other's outboxes.
	 */
	readonly tag?: string | undefined;
}

export interface Session {
	readonly state: () => SessionState;
	readonly subscribe: (listener: () => void) => () => void;
	readonly submit: (text: string, mode: SubmitMode) => Promise<void>;
	readonly stop: () => Promise<void>;
	readonly answer: (question: Question, key: string) => Promise<void>;
	readonly take: () => Promise<void>;
	/** Answers a consent question (kind `consent`) by name. */
	readonly respond: (approvalId: number, decision: Decision) => Promise<void>;
	/** Sets the effort the next turn uses: a rung from `EFFORTS`. */
	readonly setEffort: (effort: string) => Promise<void>;
	readonly setModel: (model: string) => Promise<void>;
	/** The messages the conversation can be cut back to, oldest first. */
	readonly rewindPoints: () => Promise<readonly RewindPoint[]>;
	/**
	 * Cuts the conversation back to a point; the bridge then sends a fresh
	 * snapshot, and `rewound` holds until it comes. A refusal's code is
	 * `bad_request` when the point is gone (see `codeOf`).
	 */
	readonly rewindTo: (index: number) => Promise<void>;
	/** Starts a background task; a leading `solo` runs it on one worker. */
	readonly startTask: (brief: string) => Promise<void>;
	readonly choose: (repo: string) => void;
	/** Lets go of a message the app is unsure was sent. */
	readonly dismiss: (id: number) => void;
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

/** How long an attach must last before a failed engine is retried from the first wait again. */
const SETTLED = 30_000;

const NOT_CONNECTED = 'Not connected to your workstation.';
const DROPPED = 'The connection dropped.';
const UNSURE =
	'The connection dropped while sending, so it may still arrive. Check the conversation before sending it again.';

const noop = (): void => undefined;

const backoff = (tries: number): number => Math.min(RETRY_FIRST * 2 ** tries, RETRY_LAST);

const messageOf = (error: unknown): string =>
	error instanceof Error ? error.message : String(error);

/** The bridge's refusal, with its code where it gave one. */
const refusal = (message: string, code: string | undefined): Error =>
	new Error(message, { cause: { code } });

/** The code of an error the bridge answered an action with, such as `bad_request`. */
export const codeOf = (error: unknown): string | undefined => {
	const cause: unknown = error instanceof Error ? error.cause : undefined;
	return typeof cause === 'object' &&
		cause !== null &&
		'code' in cause &&
		typeof cause.code === 'string'
		? cause.code
		: undefined;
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

const parse = (data: string): Frame | undefined => {
	try {
		return JSON.parse(data) as Frame;
	} catch {
		return undefined;
	}
};

export const createSession = (ports: Ports): Session => {
	const current = cell<SessionState>({
		status: 'connecting',
		repos: [],
		outbox: [],
		outdated: false,
		rewound: false,
	});
	const listeners = new Set<() => void>();
	const waiters = createWaiters();
	const tag = ports.tag === undefined || ports.tag === '' ? '' : `${ports.tag}-`;
	const link = cell<Link | undefined>(undefined);
	const generation = cell(0);
	const refs = cell(0);
	const outgoing = cell(0);
	const retries = cell(0);
	/** Attaches in a row that ended with the engine stopping or refusing. */
	const failures = cell(0);
	/** An attach is on its way: gaps and catch-ups wait for its answer. */
	const attaching = cell(false);
	/** The latest attach's ref; its answer ends `attaching`, and an older one's changes nothing. */
	const attachRef = cell('');
	/** The latest attach was refused because the bridge no longer offers the project. */
	const unoffered = cell(false);
	const chosen = cell<string | undefined>(undefined);
	const closed = cell(false);
	const cancelRetry = cell(noop);
	const cancelReattach = cell(noop);
	const cancelSettled = cell(noop);
	const cancelHeartbeat = cell(noop);
	const cancelProbe = cell(noop);
	/** Snapshots taken, so a rewind's answer can tell whether its snapshot came first. */
	const snapshots = cell(0);
	/** Opening a link, which losing one calls before it is defined. */
	const reopen = cell(noop);

	const update = (change: Partial<SessionState>): void => {
		current.current = { ...current.current, ...change };
		listeners.forEach((listener) => {
			listener();
		});
	};

	const online = (): boolean => current.current.status === 'online' && link.current !== undefined;

	const nextRef = (): string => {
		refs.current += 1;
		return `${tag}r${String(refs.current)}`;
	};

	const send = (action: Action): void => {
		link.current?.send(JSON.stringify(action));
	};

	/** Sends an action and resolves with the frame that answers its ref. */
	const ask = (
		action: Action,
		dropped = () => new Error(DROPPED),
		given?: string
	): Promise<Frame> => {
		if (!online()) {
			return Promise.reject(new Error(NOT_CONNECTED));
		}
		const ref = given ?? nextRef();
		const answer = waiters.wait(ref, dropped);
		send({ ...action, ref });
		return answer;
	};

	/** Sends an action and settles when the bridge answers its ref. */
	const request = (action: Action, dropped?: () => Error, given?: string): Promise<void> =>
		ask(action, dropped, given).then(noop);

	const settle = (ref: string | undefined, outcome: Frame | Error): boolean => {
		if (ref !== undefined && ref === attachRef.current) {
			attaching.current = false;
		}
		return waiters.settle(ref, outcome);
	};

	/** Tries the attach again after the next wait, unless the app moved on first. */
	const retryAttach = (repo: string): void => {
		cancelReattach.current();
		cancelSettled.current();
		const wait = backoff(failures.current);
		failures.current += 1;
		cancelReattach.current = ports.setTimer(() => {
			if (online() && current.current.repo === repo) {
				attach.current(repo);
			}
		}, wait);
	};

	const attachTo = (repo: string): void => {
		cancelReattach.current();
		cancelSettled.current();
		const { folded } = current.current;
		const keep = current.current.repo === repo ? folded : undefined;
		if (keep === undefined) {
			update({ repo, folded: undefined, outbox: [] });
		}
		attaching.current = true;
		const ref = nextRef();
		attachRef.current = ref;
		ask(attachFor(repo, keep), undefined, ref).then(
			() => {
				if (ref !== attachRef.current) {
					return;
				}
				update({ problem: undefined });
				// An unannounced stop may have scheduled a retry that this answer settles.
				cancelReattach.current();
				cancelSettled.current = ports.setTimer(() => {
					failures.current = 0;
				}, SETTLED);
			},
			(error: unknown) => {
				if (ref !== attachRef.current || current.current.repo !== repo || !online()) {
					return;
				}
				// A project the bridge no longer offers will not come back by asking,
				// and nothing more will arrive to settle what was waiting there.
				if (unoffered.current) {
					update({
						problem: messageOf(error),
						outbox: current.current.outbox.map((outgoing) => ({
							...outgoing,
							unsure: true,
						})),
					});
					return;
				}
				update({ problem: messageOf(error) });
				retryAttach(repo);
			}
		);
	};
	const attach = cell(attachTo);

	const reattach = (): void => {
		const { repo } = current.current;
		if (repo !== undefined && !attaching.current) {
			attachTo(repo);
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
		const before = current.current.folded?.snap.epoch;
		snapshots.current += 1;
		update({
			rewound: false,
			folded: startFold(snapshot),
			outbox: reconcile(
				current.current.outbox,
				snapshot.history,
				before !== undefined && before !== snapshot.epoch,
				snapshot.truncated === true
			),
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
					? arrived(current.current.outbox, event.text, event.ref)
					: current.current.outbox,
		});
	};

	const onError = (frame: Extract<Frame, Readonly<{ type: 'error' }>>): void => {
		const message = frame.message ?? 'The bridge refused that.';
		unoffered.current = frame.code === 'not_offered' && frame.ref === attachRef.current;
		const answered = settle(frame.ref, refusal(message, frame.code));
		if (frame.code === 'resync') {
			reattach();
			return;
		}
		if (frame.code === 'engine_stopped') {
			const { repo } = current.current;
			if (repo !== undefined && !answered) {
				update({ problem: 'The engine stopped. Starting it again…' });
				retryAttach(repo);
			}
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
			attachTo(repo);
		}
	};

	const receive = (data: string): void => {
		const frame = parse(data);
		switch (frame?.type) {
			case 'hello':
				onHello(frame);
				return;
			case 'state.snapshot':
				onSnapshot(frame.repo, frame.snapshot);
				settle(frame.ref, frame);
				return;
			case 'event':
				onEvent(frame.repo, frame.event);
				return;
			case 'ack':
			case 'rewind.points':
				settle(frame.ref, frame);
				return;
			case 'error':
				onError(frame);
				return;
			case 'pong':
				cancelProbe.current();
				return;
			case undefined:
				return;
		}
	};

	/** The link is gone: fail what waited on it and try again after a pause. */
	const lost = (): void => {
		link.current = undefined;
		generation.current += 1;
		attaching.current = false;
		cancelHeartbeat.current();
		cancelProbe.current();
		cancelReattach.current();
		cancelSettled.current();
		waiters.failAll();
		update({ status: 'offline' });
		if (closed.current) {
			return;
		}
		const wait = backoff(retries.current);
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
		try {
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
		} catch {
			lost();
		}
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
		submit: (words, mode) => {
			const text = words.trim();
			if (text === '') {
				return Promise.reject(new Error('There is nothing to send.'));
			}
			if (!online()) {
				return Promise.reject(new Error(NOT_CONNECTED));
			}
			outgoing.current += 1;
			const id = outgoing.current;
			const ref = nextRef();
			update({ outbox: [...current.current.outbox, { id, text, ref, unsure: false }] });
			const dropped = (): Error => {
				update({ outbox: markUnsure(current.current.outbox, id) });
				return new Error(UNSURE);
			};
			const sent = request({ type: 'turn.submit', text, mode }, dropped, ref);
			return sent.catch((error: unknown) => {
				if (current.current.outbox.some((sent) => sent.id === id && !sent.unsure)) {
					update({ outbox: withoutId(current.current.outbox, id) });
				}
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
		respond: (approvalId, decision) =>
			request({ type: 'approval.respond', approval_id: approvalId, decision }),
		setEffort: (effort) => request({ type: 'settings.effort', effort }),
		setModel: (model) => request({ type: 'settings.model', model }),
		rewindPoints: () =>
			ask({ type: 'rewind.list' }).then((frame) =>
				frame.type === 'rewind.points' ? frame.points : []
			),
		rewindTo: (index) => {
			const taken = snapshots.current;
			return request({ type: 'rewind.to', index }).then(() => {
				if (snapshots.current === taken) {
					update({ rewound: true });
				}
			});
		},
		startTask: (brief) => request({ type: 'task.start', brief }),
		choose: (repo) => {
			chosen.current = repo;
			ports.remember(repo);
			failures.current = 0;
			if (online()) {
				attachTo(repo);
				return;
			}
			update({ repo, folded: undefined, outbox: [] });
		},
		dismiss: (id) => {
			update({ outbox: withoutId(current.current.outbox, id) });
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
