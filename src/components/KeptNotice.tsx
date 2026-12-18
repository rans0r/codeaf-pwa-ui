import { useId } from 'react';

import type { RewindPoint } from '@/lib/protocol';

/**
 * The words of a point that was rewound to but not put back in the composer.
 * A point too long to come back has only its label, which is cut short.
 */
export const KeptQuote = ({ point }: Readonly<{ point: RewindPoint }>) => (
	<>
		<blockquote className="max-h-40 overflow-y-auto rounded-lg bg-slate-950 px-3 py-2 text-sm whitespace-pre-wrap text-slate-300">
			{point.said ?? point.label}
		</blockquote>
		{point.said === undefined ? <p className="text-sm text-slate-400">(shortened)</p> : null}
	</>
);

/**
 * Says that a message was kept out of the draft. It is always mounted, and only
 * its text changes, so the screen reader hears it as it is set.
 */
export const KeptStatus = ({ point }: Readonly<{ point: RewindPoint | undefined }>) => (
	<p className="sr-only" id="kept-status" role="status">
		{point === undefined
			? ''
			: 'Rewound. Your draft was kept; the message you went back to is above the composer.'}
	</p>
);

const button = 'min-h-11 rounded-lg px-4 font-medium active:opacity-80';

interface KeptNoticeProps {
	/** Nothing is shown without one. */
	readonly point: RewindPoint | undefined;
	/** Replaces the draft with the point's words. */
	readonly onUse: (said: string) => void;
	readonly onDismiss: () => void;
}

/**
 * A rewind that went through after its sheet closed, while the draft had
 * changed: the draft stays, and the message gone back to waits here. The app
 * announces it through `KeptStatus`, since a status mounted with its text
 * already in it may not be read out.
 */
export const KeptNotice = ({ point, onUse, onDismiss }: KeptNoticeProps) => {
	const heading = useId();
	if (point === undefined) {
		return null;
	}
	const { said } = point;
	return (
		<section aria-labelledby={heading} className="flex flex-col gap-2 px-4 pt-2">
			<p className="text-sm text-slate-300" id={heading}>
				You went back to this message; your draft was kept:
			</p>
			<KeptQuote point={point} />
			<div className="flex gap-2">
				<button className={`${button} bg-slate-800`} type="button" onClick={onDismiss}>
					Dismiss
				</button>
				{said === undefined ? null : (
					<button
						className={`${button} ml-auto bg-sky-600`}
						type="button"
						onClick={() => {
							onUse(said);
						}}
					>
						Use it
					</button>
				)}
			</div>
		</section>
	);
};
