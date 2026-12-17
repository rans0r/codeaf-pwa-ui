import { memo } from 'react';

import { DiffView } from '@/components/DiffView';
import { Markdown } from '@/components/Markdown';
import { looksLikeDiff } from '@/lib/diff';
import type { Outbox } from '@/lib/outbox';
import type { Entry } from '@/lib/protocol';

/** A tool's output: a diff line by line when it reads as one, else plain text. */
const ToolOutputBody = ({ text }: Readonly<{ text: string }>) =>
	looksLikeDiff(text) ? (
		<DiffView className="max-h-80 border-t border-slate-800 py-2" mode="strict" text={text} />
	) : (
		<pre className="max-h-80 overflow-auto border-t border-slate-800 p-3 font-mono text-xs whitespace-pre-wrap text-slate-300">
			{text}
		</pre>
	);

const ToolOutput = memo(ToolOutputBody);

const ToolRow = ({ entry }: Readonly<{ entry: Entry }>) => {
	const state =
		entry.pending === true
			? 'running'
			: entry.failed === true
				? `failed${entry.exit === undefined ? '' : ` (exit ${String(entry.exit)})`}`
				: 'done';
	return (
		<details className="rounded-lg border border-slate-800 bg-slate-900/60">
			<summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm">
				<span className="font-mono text-sky-300">{entry.tool ?? 'tool'}</span>
				<span className="min-w-0 flex-1 truncate text-slate-400">{entry.hint}</span>
				<span className={entry.failed === true ? 'text-rose-400' : 'text-slate-400'}>
					{state}
				</span>
			</summary>
			{entry.output === undefined ? null : <ToolOutput text={entry.output} />}
		</details>
	);
};

const Row = ({ entry }: Readonly<{ entry: Entry }>) => {
	switch (entry.role) {
		case 'user':
			return (
				<p className="ml-10 self-end rounded-2xl rounded-br-sm bg-sky-700 px-4 py-2 whitespace-pre-wrap">
					{entry.text}
				</p>
			);
		case 'assistant':
			return <Markdown text={entry.text ?? ''} />;
		case 'reasoning':
			return (
				<details className="text-sm text-slate-400">
					<summary className="min-h-11 cursor-pointer content-center">Thinking</summary>
					<Markdown text={entry.text ?? ''} />
				</details>
			);
		case 'tool':
			return <ToolRow entry={entry} />;
		case 'notice':
			return <p className="text-center text-sm text-slate-400">{entry.text}</p>;
		case 'error':
			return (
				<p className="rounded-lg bg-rose-950 px-3 py-2 text-sm text-rose-200">
					{entry.text}
				</p>
			);
	}
};

interface ConversationProps {
	readonly history: readonly Entry[];
	readonly truncated: boolean;
	/** A reply is streaming; screen readers wait for it to finish. */
	readonly running: boolean;
	/** How many rows were trimmed before the first, so each row keeps its key. */
	readonly first: number;
	/** Messages sent from here that have not opened a turn yet. */
	readonly outbox: Outbox;
	readonly onDismiss: (id: number) => void;
}

/**
 * The rows, newest at the bottom. The list is laid out in reverse so it
 * stays scrolled to the newest row as text streams in, with no code to keep it
 * there.
 */
export const Conversation = ({
	history,
	truncated,
	running,
	first,
	outbox,
	onDismiss,
}: ConversationProps) => (
	<section
		aria-busy={running}
		aria-label="Conversation"
		aria-relevant="additions"
		role="log"
		className="flex flex-1 flex-col-reverse overflow-y-auto overscroll-contain px-4 py-3"
	>
		<div className="flex flex-col gap-3">
			{truncated ? (
				<p className="text-center text-xs text-slate-400">
					Earlier messages are on your workstation.
				</p>
			) : null}
			{history.map((entry, index) => (
				<Row entry={entry} key={first + index} />
			))}
			{outbox.map((outgoing) => (
				<div
					className="ml-10 self-end rounded-2xl rounded-br-sm border border-dashed border-sky-700 px-4 py-2 text-slate-300"
					key={`out-${String(outgoing.id)}`}
				>
					<p className="whitespace-pre-wrap">{outgoing.text}</p>
					{outgoing.unsure ? (
						<p className="flex items-center gap-2 text-xs text-amber-300">
							May not have been sent
							<button
								className="min-h-11 px-2 text-slate-300 underline"
								aria-label={`Dismiss “${outgoing.text.slice(0, 40)}”`}
								type="button"
								onClick={() => {
									onDismiss(outgoing.id);
								}}
							>
								Dismiss
							</button>
						</p>
					) : (
						<p className="text-xs text-slate-400">Waiting to send</p>
					)}
				</div>
			))}
		</div>
	</section>
);
