/**
 * The wire between the app and the `codeaf pwa` bridge. It mirrors
 * internal/pwabridge/protocol.go in rans0r/codeaf-pwa-fork field for field; a
 * change there is a change here.
 */

/** The wire version this app was built against. */
export const PROTOCOL_VERSION = 1;

export type SubmitMode = 'send' | 'steer' | 'queue';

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
	| Readonly<{ type: 'keyboard.take'; ref?: string }>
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
	| 'driver';

/** One thing that happened. `seq` is per repo and strictly increasing. */
export interface Event {
	readonly seq: number;
	readonly kind: EventKind;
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
}

/** Error codes. The app reattaches on `resync` and `engine_stopped`. */
type ErrorCode =
	'bad_request' | 'not_attached' | 'not_offered' | 'failed' | 'resync' | 'engine_stopped';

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
	| Readonly<{
			type: 'error';
			ref?: string | undefined;
			repo?: string | undefined;
			message?: string | undefined;
			code?: ErrorCode | undefined;
	  }>
	| Readonly<{ type: 'pong'; ref?: string }>;
