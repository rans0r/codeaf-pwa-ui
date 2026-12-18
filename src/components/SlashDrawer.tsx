import type { KeyboardEvent } from 'react';

import type { Command } from '@/lib/commands';

/** The button in the row before or after this one's. */
const sibling = (button: HTMLElement, forward: boolean): HTMLElement | null | undefined => {
	const row = button.closest('li');
	const next = forward ? row?.nextElementSibling : row?.previousElementSibling;
	return next?.querySelector('button');
};

interface SlashDrawerProps {
	readonly commands: readonly Command[];
	readonly onPick: (command: Command) => void;
	/** ArrowUp from the first row, or ArrowDown from the last: back to the composer. */
	readonly onLeave: () => void;
	/** Escape: close the list and go back to the composer. */
	readonly onDismiss: () => void;
}

/**
 * The commands that match what is typed after a "/". Tapping one, or Return on
 * it, picks it; the arrow keys move between them, and Escape closes the list.
 */
export const SlashDrawer = ({ commands, onPick, onLeave, onDismiss }: SlashDrawerProps) => {
	const move = (key: KeyboardEvent<HTMLButtonElement>): void => {
		if (key.key === 'Escape') {
			key.preventDefault();
			onDismiss();
			return;
		}
		if (key.key !== 'ArrowDown' && key.key !== 'ArrowUp') {
			return;
		}
		key.preventDefault();
		const next = sibling(key.currentTarget, key.key === 'ArrowDown');
		if (next === null || next === undefined) {
			onLeave();
			return;
		}
		next.focus();
	};
	return commands.length === 0 ? null : (
		<ul
			aria-label="Commands"
			className="flex flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-900"
			id="slash-commands"
		>
			{commands.map((command) => (
				<li className="border-b border-slate-800 last:border-b-0" key={command.name}>
					<button
						className="flex min-h-11 w-full items-center gap-3 px-3 text-left focus:bg-slate-800 active:bg-slate-800"
						type="button"
						onClick={() => {
							onPick(command);
						}}
						onKeyDown={move}
					>
						<span className="font-mono text-sky-300">/{command.name}</span>
						<span className="text-sm text-slate-400">{command.hint}</span>
					</button>
				</li>
			))}
		</ul>
	);
};
