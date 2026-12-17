import { cell } from './cell';

/**
 * What a line of a unified diff is: a file header (`diff --git`, `---`,
 * `+++`), other header lines git writes (`index`, modes, renames, `\ No
 * newline`), a hunk header (`@@`), or a line added, removed or kept.
 */
export type DiffKind = 'file' | 'meta' | 'hunk' | 'added' | 'removed' | 'context';

interface DiffLine {
	readonly kind: DiffKind;
	readonly text: string;
}

const HUNK = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/u;

const META = [
	'index ',
	'new file mode',
	'deleted file mode',
	'old mode',
	'new mode',
	'similarity index',
	'dissimilarity index',
	'rename from',
	'rename to',
	'copy from',
	'copy to',
	'Binary files',
	'\\',
];

const lines = (text: string): readonly string[] => text.replace(/\r?\n$/u, '').split(/\r?\n/u);

const fileHeader = (line: string, previous: string, next: string): boolean =>
	line.startsWith('diff ') ||
	(line.startsWith('--- ') && next.startsWith('+++ ')) ||
	(line.startsWith('+++ ') && previous.startsWith('--- '));

/** Whether some text, such as a tool's output, reads as a unified diff. */
export const looksLikeDiff = (text: string): boolean => {
	const all = lines(text);
	return all.some(
		(line, at) =>
			line.startsWith('diff --git ') ||
			HUNK.test(line) ||
			(line.startsWith('--- ') && (all[at + 1] ?? '').startsWith('+++ '))
	);
};

/** A line outside a hunk whose length git gave, judged by its first characters. */
const loose = (line: string, previous: string, next: string): DiffKind => {
	if (fileHeader(line, previous, next)) {
		return 'file';
	}
	if (line.startsWith('@@')) {
		return 'hunk';
	}
	if (META.some((prefix) => line.startsWith(prefix))) {
		return 'meta';
	}
	return line.startsWith('+') ? 'added' : line.startsWith('-') ? 'removed' : 'context';
};

/** A line inside a counted hunk, or undefined where the hunk ended early. */
const counted = (line: string): DiffKind | undefined => {
	const first = line.charAt(0);
	return first === '+'
		? 'added'
		: first === '-'
			? 'removed'
			: first === ' ' || first === ''
				? 'context'
				: first === '\\'
					? 'meta'
					: undefined;
};

/**
 * Each line of a diff with what it is. Inside a hunk whose header gives its
 * lengths, lines are counted off, so a removed `-- comment` (`--- comment`)
 * is not taken for a file header; elsewhere, as in a hand-written ```diff
 * block, the first characters decide.
 */
export const classifyDiff = (text: string): readonly DiffLine[] => {
	const all = lines(text);
	// Lines still to come in the current hunk, old side and new side.
	const left = cell({ old: 0, new: 0 });
	return all.map((line, at): DiffLine => {
		const inHunk = left.current.old > 0 || left.current.new > 0;
		const inside = inHunk ? counted(line) : undefined;
		if (inside !== undefined) {
			left.current = {
				old: left.current.old - (inside === 'added' || inside === 'meta' ? 0 : 1),
				new: left.current.new - (inside === 'removed' || inside === 'meta' ? 0 : 1),
			};
			return { kind: inside, text: line };
		}
		const kind = loose(line, all[at - 1] ?? '', all[at + 1] ?? '');
		const hunk = kind === 'hunk' ? HUNK.exec(line) : null;
		left.current =
			hunk === null
				? { old: 0, new: 0 }
				: { old: Number(hunk[1] ?? '1'), new: Number(hunk[2] ?? '1') };
		return { kind, text: line };
	});
};
