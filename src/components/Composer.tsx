import { type Dispatch, type SetStateAction, useRef, useState } from 'react';

import { SlashDrawer } from '@/components/SlashDrawer';
import { useAction } from '@/components/useAction';
import {
	type ArgCommand,
	type Command,
	oneLine,
	parseCommand,
	type SheetName,
	suggest,
	takesArg,
} from '@/lib/commands';
import type { SubmitMode } from '@/lib/protocol';

interface ComposerProps {
	readonly online: boolean;
	readonly running: boolean;
	readonly driving: boolean;
	/**
	 * A rewind went through, the link is up and the conversation it left has not
	 * come back yet. Offline, the box says it waits for the workstation instead.
	 */
	readonly rewound: boolean;
	/** The draft lives with the app, so a rewind can put a message back in it. */
	readonly draft: string;
	readonly onDraft: Dispatch<SetStateAction<string>>;
	readonly onSubmit: (text: string, mode: SubmitMode) => Promise<void>;
	readonly onStop: () => Promise<void>;
	readonly onTake: () => Promise<void>;
	/** A slash command with an argument, run instead of being sent: "/effort high". */
	readonly onCommand: (name: ArgCommand, arg: string) => Promise<void>;
	/** A slash command that needs its sheet, with where focus goes back to. */
	readonly onOpen: (name: SheetName, from: HTMLElement | null) => void;
}

/** What the screen reader hears about the command list as it opens or changes. */
const hintFor = (count: number): string =>
	count === 0 ? '' : `${String(count)} command${count === 1 ? '' : 's'}. Press Down to choose.`;

/** What the box says while it is empty. */
const placeholderFor = (online: boolean, rewound: boolean): string => {
	if (online) {
		return 'Ask codeaf, or type / for commands…';
	}
	return rewound ? 'Catching up after the rewind…' : 'Waiting for your workstation…';
};

const button = 'min-h-11 rounded-lg px-4 font-medium disabled:opacity-40 active:opacity-80';

/**
 * Where you type. While a turn runs, a message can steer it or wait for it to
 * end. The draft stays until the bridge takes it, so a dropped link loses
 * nothing, and Stop works while a send is still on its way. A known slash
 * command runs here rather than going to the model, which would read it as
 * words.
 */
export const Composer = ({
	online,
	running,
	driving,
	rewound,
	draft,
	onDraft,
	onSubmit,
	onStop,
	onTake,
	onCommand,
	onOpen,
}: ComposerProps) => {
	const [problem, setProblem] = useState<string>();
	const box = useRef<HTMLTextAreaElement>(null);
	const sending = useAction(setProblem);
	const stopping = useAction(setProblem);
	const taking = useAction(setProblem);
	/** The draft the command list was closed on with Escape; it stays closed until the draft changes. */
	const [dismissed, setDismissed] = useState<string>();
	const blocked = !online || sending.busy || draft.trim() === '';
	const commands = online && draft !== dismissed ? suggest(draft) : [];
	const listing = commands.length > 0;

	const dismiss = (): void => {
		setDismissed(draft);
		box.current?.focus();
	};

	/** Clears the draft once it is done with, keeping anything typed since. */
	const clear = (sent: string) => (): void => {
		onDraft((now) => (now === sent ? '' : now));
	};

	const pick = (command: Pick<Command, 'name'>): void => {
		onDraft('');
		if (command.name === 'stop') {
			stopping.run(onStop);
			box.current?.focus();
			return;
		}
		onOpen(command.name, box.current);
	};

	const submit = (mode: SubmitMode): void => {
		const sent = draft;
		const command = parseCommand(sent);
		if (command === undefined) {
			sending.run(() => onSubmit(sent, mode), clear(sent));
			return;
		}
		if (command.name === 'stop') {
			stopping.run(onStop, clear(sent));
			return;
		}
		if (takesArg(command.name) && command.arg !== '') {
			const { name, arg } = command;
			if (oneLine(name) && arg.includes('\n')) {
				setProblem(`/${name} takes one line only.`);
				return;
			}
			sending.run(() => onCommand(name, arg), clear(sent));
			return;
		}
		pick(command);
	};

	return (
		<form
			className="flex flex-col gap-2 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
			onSubmit={(event) => {
				event.preventDefault();
				if (!blocked) {
					submit(running ? 'steer' : 'send');
				}
			}}
		>
			{driving || !online ? null : (
				<button
					className={`${button} bg-slate-800 text-sm`}
					disabled={taking.busy}
					type="button"
					onClick={() => {
						taking.run(onTake);
					}}
				>
					Use this phone as the keyboard
				</button>
			)}
			<SlashDrawer
				commands={commands}
				onDismiss={dismiss}
				onLeave={() => {
					box.current?.focus();
				}}
				onPick={pick}
			/>
			<label className="sr-only" htmlFor="composer">
				Message
			</label>
			{/* The box stays a plain text box; this says when the command list opens or changes. */}
			<p className="sr-only" id="slash-hint" role="status">
				{hintFor(commands.length)}
			</p>
			<textarea
				aria-controls={listing ? 'slash-commands' : undefined}
				aria-describedby="slash-hint"
				className="max-h-40 min-h-11 resize-none rounded-lg bg-slate-900 px-3 py-2 text-base"
				enterKeyHint="enter"
				id="composer"
				placeholder={placeholderFor(online, rewound)}
				ref={box}
				rows={2}
				value={draft}
				onChange={(change) => {
					const typed = change.target.value;
					// A list closed with Escape opens again once the draft moves on from it.
					if (typed !== dismissed) {
						setDismissed(undefined);
					}
					onDraft(typed);
				}}
				onKeyDown={(key) => {
					// Down from the box moves into the command list, the way a menu opens.
					if (key.key === 'ArrowDown' && listing) {
						key.preventDefault();
						document.querySelector<HTMLElement>('#slash-commands button')?.focus();
						return;
					}
					if (key.key === 'Escape' && listing) {
						key.preventDefault();
						dismiss();
						return;
					}
					// Return makes a new line, as on a phone; Ctrl or Cmd with Return sends.
					if (
						key.key === 'Enter' &&
						(key.ctrlKey || key.metaKey) &&
						!key.nativeEvent.isComposing
					) {
						key.preventDefault();
						key.currentTarget.form?.requestSubmit();
					}
				}}
			/>
			{problem === undefined ? null : (
				<p className="text-sm text-rose-300" role="alert">
					{problem}
				</p>
			)}
			<div className="flex gap-2">
				{running ? (
					<>
						<button
							className={`${button} bg-rose-800`}
							disabled={!online || stopping.busy}
							type="button"
							onClick={() => {
								stopping.run(onStop);
							}}
						>
							Stop
						</button>
						<span className="flex-1" />
						<button
							className={`${button} bg-slate-800`}
							disabled={blocked}
							type="button"
							onClick={() => {
								submit('queue');
							}}
						>
							Queue
						</button>
						<button className={`${button} bg-sky-600`} disabled={blocked} type="submit">
							Steer
						</button>
					</>
				) : (
					<button
						className={`${button} ml-auto bg-sky-600`}
						disabled={blocked}
						type="submit"
					>
						Send
					</button>
				)}
			</div>
		</form>
	);
};
