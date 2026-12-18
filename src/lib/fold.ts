import type { Entry, Event, Question, Snapshot, Task } from './protocol';

/**
 * Folds the bridge's events into the conversation, the same way the bridge
 * folds them into the snapshots it sends (internal/pwabridge/fold.go). The
 * cases in testdata/fold.json are shared with the bridge and are the contract.
 */

/** How many rows a snapshot carries. */
const HISTORY_ROOM = 400;

/** The most of one tool row's output kept, in UTF-8 bytes. */
const OUTPUT_ROOM = 16 << 10;

/** How many background tasks a snapshot remembers. */
const TASK_ROOM = 50;

/** A conversation being kept up to date. */
export interface Folded {
	readonly snap: Snapshot;
	/** The index of the assistant or reasoning row still receiving text, or -1. */
	readonly open: number;
	/** How many rows were trimmed from the front, so a row keeps its number as rows go. */
	readonly dropped: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Keeps the tail, on a character boundary: the end of a command's output says how it went. */
export const clip = (text: string): string => {
	const bytes = encoder.encode(text);
	if (bytes.length <= OUTPUT_ROOM) {
		return text;
	}
	const first = bytes.length - OUTPUT_ROOM;
	const cut = [0, 1, 2, 3]
		.map((step) => first + step)
		.find((at) => at >= bytes.length || ((bytes[at] ?? 0) & 0xc0) !== 0x80);
	return decoder.decode(bytes.subarray(cut ?? bytes.length));
};

/** Drops the fields that are empty, as the bridge's JSON leaves them out. */
const compact = <T extends object>(value: T): T =>
	Object.fromEntries(
		Object.entries(value).filter(
			([, field]) => field !== undefined && field !== '' && field !== false
		)
	) as T;

/** Keeps the newest rows, moving the open row's index with them. */
const trim = (folded: Folded): Folded => {
	const over = folded.snap.history.length - HISTORY_ROOM;
	if (over <= 0) {
		return folded;
	}
	return {
		snap: { ...folded.snap, history: folded.snap.history.slice(over), truncated: true },
		open: folded.open >= 0 ? folded.open - over : -1,
		dropped: folded.dropped + over,
	};
};

/** A conversation starting from a snapshot. */
export const startFold = (snap: Snapshot): Folded => trim({ snap, open: -1, dropped: 0 });

const withSnap = (folded: Folded, change: Partial<Snapshot>, open = folded.open): Folded => ({
	...folded,
	snap: { ...folded.snap, ...change },
	open,
});

/** Appends a row that is not streaming. */
const add = (folded: Folded, entry: Entry): Folded =>
	trim(withSnap(folded, { history: [...folded.snap.history, compact(entry)] }, -1));

/** Appends text to the open row of the same role, or opens one. */
const stream = (folded: Folded, role: 'assistant' | 'reasoning', text: string): Folded => {
	const { history } = folded.snap;
	const open = history[folded.open];
	if (open?.role === role) {
		return withSnap(folded, {
			history: history.with(folded.open, { ...open, text: `${open.text ?? ''}${text}` }),
		});
	}
	const added = add(folded, { role, text });
	return { ...added, open: added.snap.history.length - 1 };
};

/** The index of the tool row for a call id, newest first. */
const call = (history: readonly Entry[], id: string | undefined): number =>
	id === undefined || id === ''
		? -1
		: history.findLastIndex((entry) => entry.role === 'tool' && entry.call_id === id);

const running = (folded: Folded): Folded => withSnap(folded, { running: true });

const toolOutput = (folded: Folded, event: Event): Folded => {
	const { history } = folded.snap;
	const at = call(history, event.call_id);
	const row = history[at];
	if (row === undefined) {
		return folded;
	}
	return withSnap(folded, {
		history: history.with(at, {
			...row,
			output: clip(`${row.output ?? ''}${event.text ?? ''}`),
		}),
	});
};

const toolEnd = (folded: Folded, event: Event): Folded => {
	const { history } = folded.snap;
	const at = call(history, event.call_id);
	const had = history[at];
	const ended: Entry = {
		role: 'tool',
		tool: event.tool,
		hint: event.hint,
		call_id: event.call_id,
		args: event.args,
		output: clip(event.output ?? ''),
		failed: event.failed,
		exit: event.exit,
	};
	if (had === undefined) {
		return add(folded, ended);
	}
	const row = compact({
		...ended,
		args: ended.args || had.args,
		output: ended.output || had.output,
	});
	return withSnap(folded, { history: history.with(at, row) });
};

/**
 * Removes what a failed attempt streamed: every assistant, reasoning and tool
 * row since the last thing a person said. Notices and errors stay, since they
 * say why it was tried again.
 */
const dropAttempt = (folded: Folded): Folded => {
	const { history } = folded.snap;
	const start = history.findLastIndex((entry) => entry.role === 'user') + 1;
	const attempt = history
		.slice(start)
		.filter((entry) => entry.role === 'notice' || entry.role === 'error');
	return withSnap(folded, { history: [...history.slice(0, start), ...attempt] }, -1);
};

/** Ends a turn: nothing is streaming and no call is still running. */
const settle = (folded: Folded): Folded =>
	withSnap(
		folded,
		{
			running: false,
			history: folded.snap.history.map((entry) =>
				entry.pending === true ? compact({ ...entry, pending: false }) : entry
			),
		},
		-1
	);

const ask = (folded: Folded, question: Question): Folded => {
	const { questions } = folded.snap;
	const at = questions.findIndex((have) => have.id === question.id);
	return withSnap(folded, {
		questions: at >= 0 ? questions.with(at, question) : [...questions, question],
	});
};

const unask = (folded: Folded, id: number | undefined): Folded =>
	withSnap(folded, { questions: folded.snap.questions.filter((question) => question.id !== id) });

const track = (folded: Folded, task: Task): Folded => {
	const { tasks } = folded.snap;
	const at = tasks.findIndex((have) => have.id === task.id);
	if (at >= 0) {
		return withSnap(folded, { tasks: tasks.with(at, task) });
	}
	return withSnap(folded, { tasks: [...tasks, task].slice(-TASK_ROOM) });
};

type Step = (folded: Folded, event: Event) => Folded;

const steps: Readonly<Record<Event['kind'], Step>> = {
	said: (folded, event) => running(add(folded, { role: 'user', text: event.text })),
	text: (folded, event) => running(stream(folded, 'assistant', event.text ?? '')),
	reasoning: (folded, event) =>
		running(
			event.text === undefined || event.text === ''
				? folded
				: stream(folded, 'reasoning', event.text)
		),
	tool_begin: (folded, event) =>
		running(
			add(folded, {
				role: 'tool',
				tool: event.tool,
				hint: event.hint,
				call_id: event.call_id,
				args: event.args,
				pending: true,
			})
		),
	tool_output: toolOutput,
	tool_end: toolEnd,
	retrying: dropAttempt,
	notice: (folded, event) => add(folded, { role: 'notice', text: event.text }),
	error: (folded, event) => settle(add(folded, { role: 'error', text: event.text })),
	turn_done: settle,
	title: (folded, event) => withSnap(folded, { title: event.text }),
	question: (folded, event) =>
		event.question === undefined ? folded : ask(folded, event.question),
	question_closed: (folded, event) => unask(folded, event.question_id),
	task: (folded, event) => (event.task === undefined ? folded : track(folded, event.task)),
	driver: (folded, event) =>
		event.driving === undefined ? folded : withSnap(folded, { driving: event.driving }),
	// The whole set comes each time, so a field the engine can no longer read goes.
	settings: (folded, event) =>
		event.settings === undefined ? folded : withSnap(folded, { settings: event.settings }),
};

/** Applies one event, and moves the conversation's seq to it. */
export const fold = (folded: Folded, event: Event): Folded => {
	const step = Object.hasOwn(steps, event.kind) ? steps[event.kind] : undefined;
	const next = step === undefined ? folded : step(folded, event);
	return withSnap(next, { seq: event.seq });
};
