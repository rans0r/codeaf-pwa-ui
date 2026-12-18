import { useState } from 'react';

export const messageOf = (error: unknown): string =>
	error instanceof Error ? error.message : String(error);

/** Runs one kind of action at a time and reports why the last one failed. */
export const useAction = (onProblem: (problem: string | undefined) => void) => {
	const [busy, setBusy] = useState(false);
	const run = (work: () => Promise<void>, done: () => void = () => undefined): void => {
		setBusy(true);
		onProblem(undefined);
		work().then(
			() => {
				setBusy(false);
				done();
			},
			(error: unknown) => {
				setBusy(false);
				onProblem(messageOf(error));
			}
		);
	};
	return { busy, run };
};
