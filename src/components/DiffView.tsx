import { memo } from 'react';

import { classifyDiff, type DiffKind, type DiffMode } from '@/lib/diff';

const STYLE: Readonly<Record<DiffKind, string>> = {
	file: 'font-bold text-slate-100',
	meta: 'text-slate-400',
	hunk: 'text-slate-400',
	added: 'bg-emerald-950/70 text-emerald-200',
	removed: 'bg-rose-950/70 text-rose-200',
	context: 'text-slate-300',
};

/**
 * Read before the line, so a screen reader says what changed, not just "plus".
 * Not selectable, so a copied diff is still a diff.
 */
const SPOKEN: Readonly<Partial<Record<DiffKind, string>>> = {
	added: 'added ',
	removed: 'removed ',
};

/**
 * A unified diff, line by line: added lines green, removed red, hunk headers
 * muted, file headers bold. The `+` and `-` stay in the text. Lines do not
 * wrap; the block scrolls sideways. `mode` says how to read lines outside a
 * counted hunk (see `classifyDiff`).
 */
const DiffViewBody = ({
	text,
	className,
	mode,
}: Readonly<{ text: string; className: string; mode: DiffMode }>) => (
	<pre className={`overflow-x-auto font-mono text-xs leading-5 ${className}`}>
		<code className="inline-block min-w-full">
			{classifyDiff(text, mode).map((line, at) => (
				<span
					className={`block px-3 whitespace-pre ${STYLE[line.kind]}`}
					data-kind={line.kind}
					// Lines have no identity of their own, and a diff is replaced whole.
					key={at}
				>
					{SPOKEN[line.kind] === undefined ? null : (
						<span className="sr-only select-none">{SPOKEN[line.kind]}</span>
					)}
					{line.text === '' ? ' ' : line.text}
				</span>
			))}
		</code>
	</pre>
);

export const DiffView = memo(DiffViewBody);
