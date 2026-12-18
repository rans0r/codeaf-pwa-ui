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
	/** Which opening this is; an action that ends after its sheet closed acts on no other. */
	readonly id: number;
	readonly name: SheetName;
	/** What focus goes back to when the sheet closes. */
	readonly from: HTMLElement | null;
	readonly points: Points;
	/** Which load of the points this sheet is waiting for; an older one changes nothing. */
	readonly load: number;
}

/**
 * Which quick-action sheet is open. Opening the rewind sheet asks the bridge
 * for its points at once, from the handler that opened it. Each opening has
 * an id, and closing names it, so an answer that comes after its sheet was
 * closed cannot close the one open now.
 */
export const useSheet = (rewindPoints: () => Promise<readonly RewindPoint[]>) => {
	const [open, setOpen] = useState<OpenSheet>();
	const loads = useRef(0);
	const opened = useRef(0);
	/** The id of the sheet open now, for answers that land outside a render. */
	const showing = useRef<number | undefined>(undefined);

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
		opened.current += 1;
		const id = opened.current;
		showing.current = id;
		setOpen({
			id,
			name,
			from,
			points: { state: 'loading' },
			load: name === 'rewind' ? load() : 0,
		});
	};

	const reload = (): void => {
		const mine = load();
		setOpen((now) =>
			now === undefined ? now : { ...now, points: { state: 'loading' }, load: mine }
		);
	};

	/** Whether the sheet opened as `id` is still the one open. */
	const isOpen = (id: number): boolean => showing.current === id;

	/** Closes the sheet opened as `id`, if it is still the one open. */
	const close = (id: number): void => {
		if (!isOpen(id)) {
			return;
		}
		showing.current = undefined;
		setOpen(undefined);
	};

	return { open, show, reload, close, isOpen };
};
