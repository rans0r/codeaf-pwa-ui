import { useCallback, useEffect, useInsertionEffect, useRef } from 'react';

/**
 * The one module that uses React's effects. Components subscribe to the
 * outside world through these hooks, so every side effect has a name.
 */

/** A getter, stable for the component's lifetime, that reads the latest `value`. */
const useLatest = <T>(value: T): (() => T) => {
	const latest = useRef(value);
	useInsertionEffect(() => {
		latest.current = value;
	});
	return useCallback(() => latest.current, []);
};

/**
 * Runs `subscribe` after mount and whenever `key` changes; the function it
 * returns runs on unmount or before the next subscribe.
 */
export const useSubscription = (subscribe: () => () => void, key: unknown = undefined): void => {
	const latest = useLatest(subscribe);
	useEffect(() => latest()(), [latest, key]);
};
