/**
 * The wire between the app and the `codeaf pwa` bridge. It mirrors
 * internal/pwabridge/protocol.go in rans0r/codeaf-pwa-fork field for field; a
 * change there is a change here.
 */

/** The wire version this app was built against. */
export const PROTOCOL_VERSION = 1;

export type SubmitMode = 'send' | 'steer' | 'queue';

/** The effort ladder, lowest first; `auto` lets the model decide. */
export const EFFORTS = ['auto', 'low', 'medium', 'high', 'xhigh', 'max'] as const;

/** How a consent question (kind `consent`) is answered with `approval.respond`. */
export type Decision = 'allow' | 'deny' | 'always_allow';

/** One frame from the app. Only the fields its `type` uses are read. */
export type Action =
	| Readonly<{
			type: 'session.attach';
			ref?: string | undefined;
			repo: string;
			epoch?: string | undefined;
			last_seq?: number | undefined;
	  }>
	| Readonly<{
			type: 'turn.submit';
			ref?: string | undefined;
			text: string;
			mode: SubmitMode;
	  }>
	| Readonly<{ type: 'turn.cancel'; ref?: string }>
	| Readonly<{
			type: 'question.answer';
			ref?: string | undefined;
			question_id: number;
			kind: string;
			key: string;
	  }>
	| Readonly<{
			type: 'approval.respond';
			ref?: string | undefined;
			approval_id: number;
			decision: Decision;
	  }>
	| Readonly<{ type: 'keyboard.take'; ref?: string }>
	| Readonly<{ type: 'settings.effort'; ref?: string | undefined; effort: string }>
	| Readonly<{ type: 'settings.model'; ref?: string | undefined; model: string }>
	/** Answered with a `rewind.points` frame, not an ack. */
	| Readonly<{ type: 'rewind.list'; ref?: string }>
	/** A point's index; afterwards the bridge starts a new epoch and sends `resync`. */
	| Readonly<{ type: 'rewind.to'; ref?: string | undefined; index: number }>
	/** A leading `solo` runs it on one worker. */
	| Readonly<{ type: 'task.start'; ref?: string | undefined; brief: string }>
	| Readonly<{ type: 'ping'; ref?: string }>;

/** A workspace the bridge will open. */
export interface Repo {
	readonly path: string;
	readonly name: string;
	readonly open: boolean;
	readonly title?: string | undefined;
}

type Role = 'user' | 'assistant' | 'reasoning' | 'tool' | 'notice' | 'error';

/** One row of history. */
export interface Entry {
	readonly role: Role;
	readonly text?: string | undefined;
	readonly tool?: string | undefined;
	readonly hint?: string | undefined;
	readonly call_id?: string | undefined;
	readonly args?: string | undefined;
	readonly output?: string | undefined;
	readonly failed?: boolean | undefined;
	readonly exit?: number | undefined;
	/** A tool call that has begun and not ended. */
	readonly pending?: boolean | undefined;
}

/** One answer to a question. */
interface Option {
	readonly key: string;
	readonly label: string;
}

/** Anything the engine is waiting on a person for: an approval, a proposal, an offer. */
export interface Question {
	readonly id: number;
	readonly kind: string;
	readonly head: string;
	readonly reason?: string | undefined;
	readonly detail?: string | undefined;
	readonly options: readonly Option[] | null;
}

/**
 * What the quick-action chips show. `model` or `effort` is left out when the
 * engine cannot say; `effort` is the rung the next turn will use, which a
 * level set on the model itself can outrank.
 */
export interface Settings {
	readonly model?: string | undefined;
	readonly effort?: string | undefined;
	readonly effort_supported: boolean;
}

/** A message the conversation can be cut back to, dropping it and all after it. */
export interface RewindPoint {
	readonly index: number;
	/** The message's first line, clipped for a list row. */
	readonly label: string;
	/** The whole message, for the composer; left out when it is too long. */
	readonly said?: string | undefined;
}

/** A background worker's state. */
export interface Task {
	readonly id: number;
	readonly title?: string | undefined;
	readonly state?: string | undefined;
	readonly branch?: string | undefined;
	readonly result?: string | undefined;
}

/** A whole conversation. */
export interface Snapshot {
	/** The life of the bridge's view of this repo; seqs count from 1 in each. */
	readonly epoch?: string | undefined;
	readonly seq: number;
	readonly title?: string | undefined;
	readonly history: readonly Entry[];
	readonly questions: readonly Question[];
	readonly tasks: readonly Task[];
	readonly running: boolean;
	readonly driving: boolean;
	/** Absent when the engine could not say. */
	readonly settings?: Settings | undefined;
	/** Older history was left out to keep the frame small. */
	readonly truncated?: boolean | undefined;
}

type EventKind =
	| 'said'
	| 'text'
	| 'reasoning'
	| 'tool_begin'
	| 'tool_output'
	| 'tool_end'
	| 'retrying'
	| 'notice'
	| 'error'
	| 'turn_done'
	| 'title'
	| 'question'
	| 'question_closed'
	| 'task'
	| 'driver'
	| 'settings';

/** One thing that happened. `seq` is per repo and strictly increasing. */
export interface Event {
	readonly seq: number;
	readonly kind: EventKind;
	/** On a `said`: the ref of the `turn.submit` that produced it. The fold ignores it. */
	readonly ref?: string | undefined;
	readonly turn?: number | undefined;
	readonly text?: string | undefined;
	readonly tool?: string | undefined;
	readonly hint?: string | undefined;
	readonly call_id?: string | undefined;
	readonly args?: string | undefined;
	readonly output?: string | undefined;
	readonly failed?: boolean | undefined;
	readonly exit?: number | undefined;
	readonly from?: string | undefined;
	readonly question?: Question | undefined;
	readonly question_id?: number | undefined;
	readonly task?: Task | undefined;
	readonly driving?: boolean | undefined;
	/** On a `settings` event: the whole set, replacing the snapshot's. */
	readonly settings?: Settings | undefined;
}

/**
 * Error codes. The app reattaches on `resync` and `engine_stopped`.
 * `unsupported` is an action this engine has no door for (an effort rung on a
 * model with no dial); `busy` is one refused while a turn runs.
 */
type ErrorCode =
	| 'bad_request'
	| 'not_attached'
	| 'not_offered'
	| 'failed'
	| 'resync'
	| 'engine_stopped'
	| 'unsupported'
	| 'busy';

/** One frame from the bridge. */
export type Frame =
	| Readonly<{
			type: 'hello';
			version: number;
			login?: string | undefined;
			repos?: readonly Repo[] | undefined;
	  }>
	| Readonly<{
			type: 'state.snapshot';
			ref?: string | undefined;
			repo?: string | undefined;
			snapshot: Snapshot;
	  }>
	| Readonly<{ type: 'event'; repo?: string; event: Event }>
	| Readonly<{ type: 'ack'; ref?: string; repo?: string }>
	/** Answers `rewind.list`: oldest first, at most the newest 50. */
	| Readonly<{
			type: 'rewind.points';
			ref?: string | undefined;
			repo?: string | undefined;
			points: readonly RewindPoint[];
	  }>
	| Readonly<{
			type: 'error';
			ref?: string | undefined;
			repo?: string | undefined;
			message?: string | undefined;
			code?: ErrorCode | undefined;
	  }>
	| Readonly<{ type: 'pong'; ref?: string }>;
