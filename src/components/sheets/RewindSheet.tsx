import { useState } from 'react';

import { useAction } from '@/components/useAction';
import type { RewindPoint } from '@/lib/protocol';

import { Outcome, sheetButton } from './Sheet';
import type { Points } from './useSheet';

/** Moves focus to an element as it appears, so a view that replaces another keeps it. */
const focusIn = (node: HTMLElement | null): void => {
	node?.focus();
};

interface RewindSheetProps {
	readonly points: Points;
	/** A turn is running; the bridge refuses a rewind until it ends. */
	readonly running: boolean;
	readonly onReload: () => void;
	readonly onRewind: (point: RewindPoint) => Promise<void>;
	/** The rewind went through; `point.said` belongs back in the composer. */
	readonly onDone: (point: RewindPoint) => void;
}

const Confirm = ({
	point,
	running,
	onRewind,
	onDone,
	onCancel,
}: Readonly<{
	point: RewindPoint;
	running: boolean;
	onRewind: RewindSheetProps['onRewind'];
	onDone: RewindSheetProps['onDone'];
	onCancel: () => void;
}>) => {
	const [problem, setProblem] = useState<string>();
	const rewinding = useAction(setProblem);
	return (
		<div className="flex flex-col gap-3">
			<p className="font-medium outline-none" ref={focusIn} tabIndex={-1}>
				Rewind to here? Everything after it is dropped.
			</p>
			<blockquote className="rounded-lg bg-slate-950 px-3 py-2 text-sm whitespace-pre-wrap text-slate-300">
				{point.label}
			</blockquote>
			<Outcome busy={rewinding.busy} problem={problem} waiting="Rewinding…" />
			<div className="flex gap-2">
				<button
					className={`${sheetButton} bg-slate-800`}
					disabled={rewinding.busy}
					type="button"
					onClick={onCancel}
				>
					Cancel
				</button>
				<button
					className={`${sheetButton} ml-auto bg-rose-800`}
					disabled={rewinding.busy || running}
					type="button"
					onClick={() => {
						rewinding.run(
							() => onRewind(point),
							() => {
								onDone(point);
							}
						);
					}}
				>
					Rewind
				</button>
			</div>
		</div>
	);
};

const List = ({
	points,
	running,
	onChoose,
}: Readonly<{
	points: readonly RewindPoint[];
	running: boolean;
	onChoose: (point: RewindPoint) => void;
}>) =>
	points.length === 0 ? (
		<p className="text-sm text-slate-400">Nothing to rewind to yet.</p>
	) : (
		<ul aria-label="Messages, newest first" className="flex flex-col gap-1">
			{points.toReversed().map((point) => (
				<li key={point.index}>
					<button
						className="flex min-h-11 w-full items-center rounded-lg bg-slate-800 px-3 py-2 text-left active:bg-slate-700 disabled:opacity-40"
						disabled={running}
						type="button"
						onClick={() => {
							onChoose(point);
						}}
					>
						<span className="line-clamp-2">{point.label}</span>
					</button>
				</li>
			))}
		</ul>
	);

/** The messages the conversation can be cut back to; one is confirmed before anything goes. */
export const RewindSheet = ({ points, running, onReload, onRewind, onDone }: RewindSheetProps) => {
	const [chosen, setChosen] = useState<RewindPoint>();
	if (chosen !== undefined) {
		return (
			<Confirm
				point={chosen}
				running={running}
				onCancel={() => {
					setChosen(undefined);
				}}
				onDone={onDone}
				onRewind={onRewind}
			/>
		);
	}
	return (
		<>
			<p className="text-sm text-slate-400">
				{running
					? 'A turn is running. Stop it before rewinding.'
					: 'Pick a message to go back to. It comes back to the composer to edit.'}
			</p>
			{points.state === 'loading' ? (
				<p className="text-sm text-slate-400" role="status">
					Loading messages…
				</p>
			) : null}
			{points.state === 'failed' ? (
				<>
					<p className="text-sm text-rose-300" role="alert">
						{points.problem}
					</p>
					<button
						className={`${sheetButton} self-start bg-slate-800`}
						type="button"
						onClick={onReload}
					>
						Try again
					</button>
				</>
			) : null}
			{points.state === 'ready' ? (
				<List points={points.points} running={running} onChoose={setChosen} />
			) : null}
		</>
	);
};
