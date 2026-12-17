/**
 * The one module that touches the platform's timers. Code whose behaviour
 * depends on time takes these as a port, so a test can drive the clock.
 */

/** Calls `callback` once, `ms` from now, and returns a function that cancels it. */
export const setTimer = (callback: () => void, ms: number): (() => void) => {
	const id = setTimeout(callback, ms);
	return () => {
		clearTimeout(id);
	};
};
