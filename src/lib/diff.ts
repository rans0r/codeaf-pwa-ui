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

/** A combined diff's hunk header (`@@@ -1,2 -1,2 +1,3 @@@`), one `@` per parent and one more. */
const COMBINED = /^@@@+ (?:-\d+(?:,\d+)? )+\+\d+(?:,\d+)? @@@+/u;

/** The line git writes before each file: `diff --git`, or `diff --cc` in a combined diff. */
const FILE_START = /^diff --(?:git|cc|combined) /u;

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

const headerPair = (line: string, previous: string, next: string): boolean =>
	(line.startsWith('--- ') && next.startsWith('+++ ')) ||
	(line.startsWith('+++ ') && previous.startsWith('--- '));

const fileHeader = (line: string, previous: string, next: string): boolean =>
	line.startsWith('diff ') || headerPair(line, previous, next);

/** Whether some text, such as a tool's output, reads as a unified diff. */
export const looksLikeDiff = (text: string): boolean => {
	const all = lines(text);
	return all.some(
		(line, at) =>
			FILE_START.test(line) ||
			HUNK.test(line) ||
			COMBINED.test(line) ||
			(line.startsWith('--- ') && (all[at + 1] ?? '').startsWith('+++ '))
	);
};

/**
 * Where reading has got to: lines still to come in the current hunk, old side
 * and new side; whether the last line was a file's header (so `index` and mode
 * lines are git's); and whether a hunk just ended (so `\ No newline` is git's).
 */
interface Reading {
	readonly old: number;
	readonly new: number;
	readonly header: boolean;
	readonly ended: boolean;
}

const START: Reading = { old: 0, new: 0, header: false, ended: false };

interface Step {
	readonly kind: DiffKind;
	readonly next: Reading;
}

const hunkOf = (match: RegExpExecArray): Reading => ({
	...START,
	old: Number(match[1] ?? '1'),
	new: Number(match[2] ?? '1'),
});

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

const looseStep = (line: string, previous: string, next: string): Step => {
	const kind = loose(line, previous, next);
	const hunk = kind === 'hunk' ? HUNK.exec(line) : null;
	return { kind, next: hunk === null ? START : hunkOf(hunk) };
};

/**
 * A line outside a counted hunk, where only git's own header lines count:
 * anything else is plain text. A combined hunk's lines are not counted, so
 * they read as plain text too.
 */
const strictStep = (line: string, previous: string, next: string, reading: Reading): Step => {
	const hunk = HUNK.exec(line);
	if (hunk !== null) {
		return { kind: 'hunk', next: hunkOf(hunk) };
	}
	if (COMBINED.test(line)) {
		return { kind: 'hunk', next: START };
	}
	if (FILE_START.test(line) || headerPair(line, previous, next)) {
		return { kind: 'file', next: { ...START, header: true } };
	}
	if (reading.header && META.some((prefix) => line.startsWith(prefix))) {
		return { kind: 'meta', next: reading };
	}
	return { kind: reading.ended && line.startsWith('\\') ? 'meta' : 'context', next: START };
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

const countOff = (reading: Reading, kind: DiffKind): Reading => {
	const old = reading.old - (kind === 'added' || kind === 'meta' ? 0 : 1);
	const fresh = reading.new - (kind === 'removed' || kind === 'meta' ? 0 : 1);
	return { old, new: fresh, header: false, ended: old <= 0 && fresh <= 0 };
};

/**
 * How to read lines outside a counted hunk. `loose`, for a ```diff block
 * someone wrote by hand, goes by each line's first characters. `strict`, for
 * a tool's output that may only quote a hunk, colours git's header lines and
 * counted hunks alone, so a `- item` around them stays plain.
 */
export type DiffMode = 'loose' | 'strict';

/**
 * Each line of a diff with what it is. Inside a hunk whose header gives its
 * lengths, lines are counted off, so a removed `-- comment` (`--- comment`)
 * is not taken for a file header; elsewhere `mode` decides.
 */
export const classifyDiff = (text: string, mode: DiffMode = 'loose'): readonly DiffLine[] => {
	const all = lines(text);
	const reading = cell(START);
	return all.map((line, at): DiffLine => {
		const now = reading.current;
		const inside = now.old > 0 || now.new > 0 ? counted(line) : undefined;
		const previous = all[at - 1] ?? '';
		const next = all[at + 1] ?? '';
		const step: Step =
			inside !== undefined
				? { kind: inside, next: countOff(now, inside) }
				: mode === 'strict'
					? strictStep(line, previous, next, now)
					: looseStep(line, previous, next);
		reading.current = step.next;
		return { kind: step.kind, text: line };
	});
};
