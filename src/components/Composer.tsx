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

/**
 * Where you type. While a turn runs, a message can steer it or wait for it to
 * end; the draft stays until the bridge takes it, so a dropped link loses
 * nothing.
 */
export const Composer = ({ online, running, driving, onSubmit, onStop, onTake }: ComposerProps) => {
	const [draft, setDraft] = useState('');
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string>();
	const empty = draft.trim() === '';

	const run = (work: () => Promise<void>, clear: boolean): void => {
		setBusy(true);
		setProblem(undefined);
		work().then(
			() => {
				setBusy(false);
				if (clear) {
					setDraft('');
				}
			},
			(error: unknown) => {
				setBusy(false);
				setProblem(error instanceof Error ? error.message : String(error));
			}
		);
	};
	const submit = (mode: SubmitMode): void => {
		run(() => onSubmit(draft, mode), true);
	};

	return (
		<form
			className="flex flex-col gap-2 border-t border-slate-800 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
			onSubmit={(event) => {
				event.preventDefault();
				submit(running ? 'steer' : 'send');
			}}
		>
			{driving || !online ? null : (
				<button
					className={`${button} bg-slate-800 text-sm`}
					disabled={busy}
					type="button"
					onClick={() => {
						run(onTake, false);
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
				enterKeyHint="send"
				id="composer"
				placeholder={online ? 'Ask codeaf…' : 'Waiting for your workstation…'}
				rows={2}
				value={draft}
				onChange={(change) => {
					setDraft(change.target.value);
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
							disabled={!online || busy}
							type="button"
							onClick={() => {
								run(onStop, false);
							}}
						>
							Stop
						</button>
						<span className="flex-1" />
						<button
							className={`${button} bg-slate-800`}
							disabled={!online || busy || empty}
							type="button"
							onClick={() => {
								submit('queue');
							}}
						>
							Queue
						</button>
						<button
							className={`${button} bg-sky-600`}
							disabled={!online || busy || empty}
							type="submit"
						>
							Steer
						</button>
					</>
				) : (
					<button
						className={`${button} ml-auto bg-sky-600`}
						disabled={!online || busy || empty}
						type="submit"
					>
						Send
					</button>
				)}
			</div>
		</form>
	);
};
