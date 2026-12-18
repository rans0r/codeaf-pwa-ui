import { useRef, useState } from 'react';

import { messageOf } from '@/components/useAction';
import type { SheetName } from '@/lib/commands';
import type { RewindPoint } from '@/lib/protocol';

/** The rewind sheet's list, as far as it has come. */
export type Points =
	| Readonly<{ state: 'loading' }>
	| Readonly<{ state: 'ready'; points: readonly RewindPoint[] }>
	| Readonly<{ state: 'failed'; problem: string }>;

export interface OpenSheet {
	readonly name: SheetName;
	/** What focus goes back to when the sheet closes. */
	readonly from: HTMLElement | null;
	readonly points: Points;
	/** Which load of the points this sheet is waiting for; an older one changes nothing. */
	readonly load: number;
}

/**
 * Which quick-action sheet is open. Opening the rewind sheet asks the bridge
 * for its points at once, from the handler that opened it.
 */
export const useSheet = (rewindPoints: () => Promise<readonly RewindPoint[]>) => {
	const [open, setOpen] = useState<OpenSheet>();
	const loads = useRef(0);

	const load = (): number => {
		loads.current += 1;
		const mine = loads.current;
		const land = (points: Points): void => {
			setOpen((now) => (now?.load === mine ? { ...now, points } : now));
		};
		rewindPoints().then(
			(points) => {
				land({ state: 'ready', points });
			},
			(error: unknown) => {
				land({ state: 'failed', problem: messageOf(error) });
			}
		);
		return mine;
	};

	const show = (name: SheetName, from: HTMLElement | null): void => {
		setOpen({ name, from, points: { state: 'loading' }, load: name === 'rewind' ? load() : 0 });
	};

	const reload = (): void => {
		const mine = load();
		setOpen((now) =>
			now === undefined ? now : { ...now, points: { state: 'loading' }, load: mine }
		);
	};

	const close = (): void => {
		setOpen(undefined);
	};

	return { open, show, reload, close };
};
