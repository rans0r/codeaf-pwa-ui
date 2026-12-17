import type { Entry } from '@/lib/protocol';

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
				<span className={entry.failed === true ? 'text-rose-400' : 'text-slate-500'}>
					{state}
				</span>
			</summary>
			{entry.output === undefined ? null : (
				<pre className="max-h-80 overflow-auto border-t border-slate-800 p-3 font-mono text-xs whitespace-pre-wrap text-slate-300">
					{entry.output}
				</pre>
			)}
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
			return <p className="whitespace-pre-wrap">{entry.text}</p>;
		case 'reasoning':
			return (
				<details className="text-sm text-slate-400">
					<summary className="min-h-11 cursor-pointer content-center">Thinking</summary>
					<p className="whitespace-pre-wrap">{entry.text}</p>
				</details>
			);
		case 'tool':
			return <ToolRow entry={entry} />;
		case 'notice':
			return <p className="text-center text-sm text-slate-400">{entry.text}</p>;
		case 'error':
			return (
				<p className="rounded-lg bg-rose-950 px-3 py-2 text-sm text-rose-200" role="alert">
					{entry.text}
				</p>
			);
	}
};

interface ConversationProps {
	readonly history: readonly Entry[];
	readonly truncated: boolean;
	/** Messages sent from here that have not opened a turn yet. */
	readonly outbox: readonly string[];
}

/**
 * The rows, newest at the bottom. The list is laid out in reverse so it
 * stays scrolled to the newest row as text streams in, with no code to keep it
 * there.
 */
export const Conversation = ({ history, truncated, outbox }: ConversationProps) => (
	<section
		aria-label="Conversation"
		className="flex flex-1 flex-col-reverse overflow-y-auto overscroll-contain px-4 py-3"
	>
		<div className="flex flex-col gap-3">
			{truncated ? (
				<p className="text-center text-xs text-slate-500">
					Earlier messages are on your workstation.
				</p>
			) : null}
			{history.map((entry, index) => (
				// Rows only ever append or change in place, so a row's place is its identity.
				<Row entry={entry} key={index} />
			))}
			{outbox.map((text, index) => (
				<p
					className="ml-10 self-end rounded-2xl rounded-br-sm border border-dashed border-sky-700 px-4 py-2 whitespace-pre-wrap text-slate-300"
					// The same words can wait twice, so the place tells them apart.
					key={`${String(index)}:${text}`}
				>
					{text}
					<span className="block text-xs text-slate-400">Waiting to send</span>
				</p>
			))}
		</div>
	</section>
);
