import type { Entry } from './protocol';

/**
 * Messages sent from this phone that have not opened a turn yet. A message
 * sent while a turn runs waits for it to end, and the bridge announces it (a
 * `said` event) only when its own turn starts, so until then the app shows it
 * here.
 */
interface Outgoing {
	readonly id: number;
	readonly text: string;
	/** The ref of the `turn.submit` that sent it, which its `said` event carries back. */
	readonly ref?: string | undefined;
	/**
	 * The link dropped before the bridge answered. The bridge finishes a send it
	 * has read, so the message may still arrive; it says so until it does or is
	 * dismissed.
	 */
	readonly unsure: boolean;
}

export type Outbox = readonly Outgoing[];

/**
 * The outbox without the message that just opened a turn. A `said` that
 * carries a ref names its send exactly; one with a ref this phone never made
 * was sent from another phone and lets nothing go. A `said` with no ref (an
 * older bridge, or the terminal) lets go of the oldest message with its words.
 */
export const arrived = (
	outbox: Outbox,
	text: string | undefined,
	ref: string | undefined = undefined
): Outbox => {
	const at =
		ref === undefined || ref === ''
			? outbox.findIndex((outgoing) => outgoing.text === text)
			: outbox.findIndex((outgoing) => outgoing.ref === ref);
	return at < 0 ? outbox : outbox.toSpliced(at, 1);
};

/**
 * The outbox after a fresh snapshot. Messages open turns in the order they
 * were sent, so the ones that arrived are the oldest few, and they are the
 * newest things a person said there: the longest such run is taken away.
 * The rest wait on, unless the snapshot cannot settle them: if the bridge
 * restarted (`restarted`), its queue is gone; if older rows were trimmed
 * (`truncated`) or the words appear further back, the message may have
 * arrived among the missed events. Those are marked unsure, and a later
 * `said` still lets them go.
 *
 * Once a bridge has trimmed a long conversation, every later snapshot is
 * truncated, so leftovers there are always unsure: the safe side to err on.
 *
 * Words alone cannot tell a message from an earlier one with the same words,
 * so a "continue" sent right after another "continue" can be taken for
 * arrived. Snapshots carry no refs; only a `said` event says which send
 * opened a turn.
 */
export const reconcile = (
	outbox: Outbox,
	history: readonly Entry[],
	restarted: boolean,
	truncated: boolean
): Outbox => {
	const said = history.filter((entry) => entry.role === 'user').map((entry) => entry.text);
	const longest = outbox
		.map((_, index) => outbox.length - index)
		.find((count) =>
			outbox
				.slice(0, count)
				.every((outgoing, index) => said.at(index - count) === outgoing.text)
		);
	const left = outbox.slice(longest ?? 0);
	return left.map((outgoing) => ({
		...outgoing,
		unsure: outgoing.unsure || restarted || truncated || said.includes(outgoing.text),
	}));
};

export const withoutId = (outbox: Outbox, id: number): Outbox =>
	outbox.filter((outgoing) => outgoing.id !== id);

export const markUnsure = (outbox: Outbox, id: number): Outbox =>
	outbox.map((outgoing) => (outgoing.id === id ? { ...outgoing, unsure: true } : outgoing));
