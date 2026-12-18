import { useRef, useState } from 'react';

import { KeptQuote } from '@/components/KeptNotice';
import { messageOf, useAction } from '@/components/useAction';
import { useSubscription } from '@/lib/effects';
import type { RewindPoint } from '@/lib/protocol';
import { codeOf } from '@/lib/session';

import { Outcome, sheetButton } from './Sheet';
import type { Points } from './useSheet';

/** Moves focus to an element as it appears, so a view that replaces another keeps it. */
const focusIn = (node: HTMLElement | null): void => {
	node?.focus();
};

/** Focuses a row as it appears, or the dialog when the row cannot take it (it is disabled). */
const focusRow = (node: HTMLElement | null): void => {
	node?.focus();
	if (node !== null && document.activeElement !== node) {
		node.closest<HTMLElement>('[role="dialog"]')?.focus();
	}
};

const noop = (): void => undefined;

interface RewindSheetProps {
	readonly points: Points;
	/** Which load of the points is shown; a new one drops the point being confirmed. */
	readonly load: number;
	/** The conversation's epoch; a rewind from anywhere starts a new one. */
	readonly epoch: string | undefined;
	/** A turn is running; the bridge refuses a rewind until it ends. */
	readonly running: boolean;
	/** The link to the workstation is up; a list that failed while it was down is read again. */
	readonly online: boolean;
	/** The composer's draft, read when Rewind is pressed. */
	readonly draft: string;
	readonly onReload: () => void;
	readonly onRewind: (point: RewindPoint) => Promise<void>;
	/**
	 * The rewind went through; `point.said` belongs back in the composer unless
	 * the draft changed from `before`. False says the draft was kept, and the
	 * sheet shows the message instead.
	 */
	readonly onDone: (point: RewindPoint, before: string) => boolean;
}

const Confirm = ({
	point,
	running,
	draft,
	onRewind,
	onDone,
	onCancel,
}: Readonly<{
	point: RewindPoint;
	running: boolean;
	draft: string;
	onRewind: RewindSheetProps['onRewind'];
	onDone: (point: RewindPoint, before: string) => void;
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
			{point.said === undefined ? (
				<p className="text-sm text-slate-400">
					This message is too long to put back in the composer.
				</p>
			) : null}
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
						const before = draft;
						rewinding.run(
							() => onRewind(point),
							() => {
								onDone(point, before);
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
	focus,
	onChoose,
}: Readonly<{
	points: readonly RewindPoint[];
	running: boolean;
	/** The row to focus as the list appears: the one a Cancel came back from. */
	focus: number | undefined;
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
						ref={point.index === focus ? focusRow : undefined}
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

/** What the list's freshness depends on. */
type Freshness = Readonly<{ epoch: string | undefined; running: boolean; online: boolean }>;

/**
 * Reads the list again when it may be out of date: the conversation moved to
 * a new epoch (a rewind from anywhere), a turn ended and added a message, or
 * the link came back (a reconnect that replays the same epoch included).
 * `onReload` hears whether the link coming back was a reason.
 */
const useFresh = (now: Freshness, onReload: (reconnected: boolean) => void): void => {
	const seen = useRef(now);
	const { epoch, running, online } = now;
	useSubscription(
		() => {
			const was = seen.current;
			seen.current = now;
			const reconnected = !was.online && online;
			if (was.epoch !== epoch || (was.running && !running) || reconnected) {
				onReload(reconnected);
			}
			return noop;
		},
		`${epoch ?? ''} ${String(running)} ${String(online)}`
	);
};

/** A view's state that holds only for the load of the list it was made from. */
type OfLoad<T> = Readonly<{ value: T; load: number }>;

/** The messages the conversation can be cut back to; one is confirmed before anything goes. */
export const RewindSheet = ({
	points,
	load,
	epoch,
	running,
	online,
	draft,
	onReload,
	onRewind,
	onDone,
}: RewindSheetProps) => {
	const [chosen, setChosen] = useState<OfLoad<RewindPoint>>();
	const [back, setBack] = useState<OfLoad<number>>();
	/** Why the list was read again under the point being confirmed, which is gone. */
	const [stale, setStale] = useState<string>();
	/** The words of a rewind that went through after the draft changed, so the draft was kept. */
	const [kept, setKept] = useState<RewindPoint>();
	const point = chosen?.load === load ? chosen.value : undefined;
	useFresh({ epoch, running, online }, (reconnected) => {
		// A reconnect drops the point being confirmed with the old list; say so rather than lose it quietly.
		if (reconnected && point !== undefined) {
			setStale('The connection dropped; the list has been read again.');
		}
		onReload();
	});

	if (point !== undefined) {
		return (
			<Confirm
				draft={draft}
				point={point}
				running={running}
				onCancel={() => {
					setBack({ value: point.index, load });
					setChosen(undefined);
				}}
				onDone={(done, before) => {
					if (!onDone(done, before)) {
						setKept(done);
						setChosen(undefined);
					}
				}}
				onRewind={(target) =>
					onRewind(target).catch((error: unknown) => {
						// The list was read before the conversation changed: read it again.
						if (codeOf(error) === 'bad_request') {
							setStale(`${messageOf(error)} The list has been read again.`);
							onReload();
						}
						throw error;
					})
				}
			/>
		);
	}
	return (
		<>
			{kept === undefined ? null : (
				<div className="flex flex-col gap-2">
					<p className="text-sm text-slate-300 outline-none" ref={focusIn} tabIndex={-1}>
						Rewound. Your draft changed in the meantime, so it was left as it is. The
						message you went back to:
					</p>
					<KeptQuote point={kept} />
				</div>
			)}
			<p className="text-sm text-slate-400">
				{running
					? 'A turn is running. Stop it before rewinding.'
					: 'Pick a message to go back to. It comes back to the composer to edit.'}
			</p>
			{stale === undefined ? null : (
				<p
					className="text-sm text-rose-300 outline-none"
					ref={focusIn}
					role="alert"
					tabIndex={-1}
				>
					{stale}
				</p>
			)}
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
				<List
					focus={back?.load === load ? back.value : undefined}
					points={points.points}
					running={running}
					onChoose={(picked) => {
						setStale(undefined);
						setChosen({ value: picked, load });
					}}
				/>
			) : null}
		</>
	);
};
