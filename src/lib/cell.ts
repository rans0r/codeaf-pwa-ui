/**
 * A value that changes, where `let` is not allowed. Written and read through
 * `current`, the same shape as a React ref, so either can stand for the other.
 * The same primitive as `cell()` in @skysa/storage.
 */
export interface Cell<T> {
	current: T;
}

// eslint-disable-next-line no-restricted-syntax -- the one `{ current }` literal
export const cell = <T>(initial: T): Cell<T> => ({ current: initial });
