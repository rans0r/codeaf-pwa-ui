import type { Frame } from './protocol';

/**
 * The actions waiting for the bridge to answer their ref. The frame that
 * answers (an ack, a snapshot, a list of rewind points) settles the wait with
 * itself; an error frame or a dropped link settles it with an error.
 */

interface Waiter {
	readonly resolve: (frame: Frame) => void;
	readonly reject: (error: Error) => void;
	/** What a dropped link does to this action; it fails with the error returned. */
	readonly dropped: () => Error;
}

export interface Waiters {
	/** Waits for the frame that answers `ref`. Call it before sending the action. */
	readonly wait: (ref: string, dropped: () => Error) => Promise<Frame>;
	/** Settles the wait for `ref`, and says whether anything waited for it. */
	readonly settle: (ref: string | undefined, outcome: Frame | Error) => boolean;
	/** The link dropped: every wait fails the way its action said it would. */
	readonly failAll: () => void;
}

export const createWaiters = (): Waiters => {
	const waiting = new Map<string, Waiter>();
	return {
		wait: (ref, dropped) =>
			new Promise<Frame>((resolve, reject) => {
				waiting.set(ref, { resolve, reject, dropped });
			}),
		settle: (ref, outcome) => {
			const waiter = ref === undefined ? undefined : waiting.get(ref);
			if (ref === undefined || waiter === undefined) {
				return false;
			}
			waiting.delete(ref);
			if (outcome instanceof Error) {
				waiter.reject(outcome);
				return true;
			}
			waiter.resolve(outcome);
			return true;
		},
		failAll: () => {
			const pending = [...waiting.values()];
			waiting.clear();
			pending.forEach((waiter) => {
				waiter.reject(waiter.dropped());
			});
		},
	};
};
