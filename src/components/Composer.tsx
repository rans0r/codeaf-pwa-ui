import { useState } from 'react';

import type { SubmitMode } from '@/lib/protocol';

interface ComposerProps {
	readonly online: boolean;
	readonly running: boolean;
	readonly driving: boolean;
	readonly onSubmit: (text: string, mode: SubmitMode) => Promise<void>;
	readonly onStop: () => Promise<void>;
	readonly onTake: () => Promise<void>;
}

const button = 'min-h-11 rounded-lg px-4 font-medium disabled:opacity-40 active:opacity-80';

const messageOf = (error: unknown): string =>
	error instanceof Error ? error.message : String(error);

/** Runs one kind of action at a time and reports why the last one failed. */
const useAction = (onProblem: (problem: string | undefined) => void) => {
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

/**
 * Where you type. While a turn runs, a message can steer it or wait for it to
 * end. The draft stays until the bridge takes it, so a dropped link loses
 * nothing, and Stop works while a send is still on its way.
 */
export const Composer = ({ online, running, driving, onSubmit, onStop, onTake }: ComposerProps) => {
	const [draft, setDraft] = useState('');
	const [problem, setProblem] = useState<string>();
	const sending = useAction(setProblem);
	const stopping = useAction(setProblem);
	const taking = useAction(setProblem);
	const blocked = !online || sending.busy || draft.trim() === '';

	const submit = (mode: SubmitMode): void => {
		const sent = draft;
		sending.run(
			() => onSubmit(sent, mode),
			() => {
				// Keep anything typed while the message was on its way.
				setDraft((now) => (now === sent ? '' : now));
			}
		);
	};

	return (
		<form
			className="flex flex-col gap-2 border-t border-slate-800 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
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
			<label className="sr-only" htmlFor="composer">
				Message
			</label>
			<textarea
				className="max-h-40 min-h-11 resize-none rounded-lg bg-slate-900 px-3 py-2 text-base"
				enterKeyHint="enter"
				id="composer"
				placeholder={online ? 'Ask codeaf…' : 'Waiting for your workstation…'}
				rows={2}
				value={draft}
				onChange={(change) => {
					setDraft(change.target.value);
				}}
				onKeyDown={(key) => {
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
