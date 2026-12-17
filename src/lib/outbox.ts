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

/** How far back a fresh snapshot is searched for messages the outbox still holds. */
const LOOKBACK = 40;

/**
 * The outbox after a fresh snapshot: each recent message a person said there
 * takes away one waiting message with the same words, oldest first.
 */
export const reconcile = (outbox: Outbox, history: readonly Entry[]): Outbox =>
	history
		.slice(-LOOKBACK)
		.filter((entry) => entry.role === 'user')
		.reduce((left, entry) => arrived(left, entry.text), outbox);

export const withoutId = (outbox: Outbox, id: number): Outbox =>
	outbox.filter((outgoing) => outgoing.id !== id);

export const markUnsure = (outbox: Outbox, id: number): Outbox =>
	outbox.map((outgoing) => (outgoing.id === id ? { ...outgoing, unsure: true } : outgoing));
