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
	/**
	 * The link dropped before the bridge answered. The bridge finishes a send it
	 * has read, so the message may still arrive; it says so until it does or is
	 * dismissed.
	 */
	readonly unsure: boolean;
}

export type Outbox = readonly Outgoing[];

/** The outbox without the oldest message with these words, which just opened a turn. */
export const arrived = (outbox: Outbox, text: string | undefined): Outbox => {
	const at = outbox.findIndex((outgoing) => outgoing.text === text);
	return at < 0 ? outbox : outbox.toSpliced(at, 1);
};

/**
 * The outbox after a fresh snapshot. Messages open turns in the order they
 * were sent, so the ones that arrived are the oldest few, and they are the
 * newest things a person said there: the longest such run is taken away.
 * The rest wait on; if the snapshot is from a new life of the bridge
 * (`restarted`), what the old one held may be gone, so they are marked unsure.
 *
 * Words alone cannot tell a message from an earlier one with the same words,
 * so a "continue" sent right after another "continue" can be taken for
 * arrived. The bridge does not yet say which send opened a turn.
 */
export const reconcile = (
	outbox: Outbox,
	history: readonly Entry[],
	restarted: boolean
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
	return restarted ? left.map((outgoing) => ({ ...outgoing, unsure: true })) : left;
};

export const withoutId = (outbox: Outbox, id: number): Outbox =>
	outbox.filter((outgoing) => outgoing.id !== id);

export const markUnsure = (outbox: Outbox, id: number): Outbox =>
	outbox.map((outgoing) => (outgoing.id === id ? { ...outgoing, unsure: true } : outgoing));
