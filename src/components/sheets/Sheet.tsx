import { type ReactNode, type RefObject, useId, useRef } from 'react';

import { useSubscription } from '@/lib/effects';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled])';

/** Keeps Tab inside the dialog, wrapping at either end. */
const trap = (dialog: HTMLElement, key: KeyboardEvent): void => {
	const inside = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
	const first = inside[0];
	const last = inside.at(-1);
	const at = document.activeElement;
	const leaving = key.shiftKey ? at === first || at === dialog : at === last;
	if (leaving || !dialog.contains(at)) {
		key.preventDefault();
		(key.shiftKey ? last : first)?.focus();
	}
};

/**
 * Gives focus back to where it came from, or to the composer when that is
 * gone or disabled (a chip is, while the app waits for the workstation).
 */
const giveBack = (to: HTMLElement | null): void => {
	const usable = to?.isConnected === true && !to.matches(':disabled');
	(usable ? to : document.getElementById('composer'))?.focus();
};

/**
 * Takes focus while the sheet is open and gives it back to `returnTo` when it
 * closes. Escape closes it, and Tab stays inside it.
 */
const useModal = (
	dialog: RefObject<HTMLElement | null>,
	returnTo: HTMLElement | null,
	onClose: () => void
): void => {
	useSubscription(() => {
		dialog.current?.focus();
		const keys = (key: KeyboardEvent): void => {
			const node = dialog.current;
			if (key.key === 'Escape') {
				key.preventDefault();
				onClose();
				return;
			}
			if (key.key === 'Tab' && node !== null) {
				trap(node, key);
			}
		};
		document.addEventListener('keydown', keys);
		return () => {
			document.removeEventListener('keydown', keys);
			giveBack(returnTo);
		};
	});
};

interface SheetProps {
	readonly title: string;
	/** Where focus goes back to when the sheet closes: the chip or the composer. */
	readonly returnTo: HTMLElement | null;
	readonly onClose: () => void;
	readonly children: ReactNode;
}

/** A modal sheet that rises from the bottom, where the thumb is. */
export const Sheet = ({ title, returnTo, onClose, children }: SheetProps) => {
	const heading = useId();
	const dialog = useRef<HTMLDivElement>(null);
	useModal(dialog, returnTo, onClose);
	return (
		<div className="fixed inset-0 z-20 flex flex-col justify-end">
			<button
				aria-label="Dismiss"
				className="absolute inset-0 bg-black/60"
				tabIndex={-1}
				type="button"
				onClick={onClose}
			/>
			<div
				aria-labelledby={heading}
				aria-modal="true"
				className="relative flex max-h-[85%] flex-col gap-3 overflow-y-auto rounded-t-2xl border-t border-slate-700 bg-slate-900 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] outline-none"
				ref={dialog}
				role="dialog"
				tabIndex={-1}
			>
				<div className="flex items-center gap-2">
					<h2 className="flex-1 text-base font-semibold" id={heading}>
						{title}
					</h2>
					<button
						className="min-h-11 rounded-lg px-3 text-slate-300 active:bg-slate-800"
						type="button"
						onClick={onClose}
					>
						Close
					</button>
				</div>
				{children}
			</div>
		</div>
	);
};

/** Why the sheet's last action was refused, or that it is still waiting. */
export const Outcome = ({
	busy,
	problem,
	waiting = 'Waiting for your workstation…',
}: Readonly<{ busy: boolean; problem: string | undefined; waiting?: string | undefined }>) => (
	<>
		{busy ? (
			<p className="text-sm text-slate-400" role="status">
				{waiting}
			</p>
		) : null}
		{problem === undefined ? null : (
			<p className="text-sm text-rose-300" role="alert">
				{problem}
			</p>
		)}
	</>
);

export const sheetButton =
	'min-h-11 rounded-lg px-4 font-medium active:opacity-80 disabled:opacity-40';
