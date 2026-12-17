import { describe, expect, it } from 'vitest';

import { clip, fold, startFold } from './fold';
import type { Event, Snapshot } from './protocol';
import cases from './testdata/fold.json';

interface Case {
	readonly name: string;
	readonly start?: Partial<Snapshot>;
	readonly events: readonly Event[];
	readonly want: Snapshot;
}

const empty: Snapshot = {
	seq: 0,
	history: [],
	questions: [],
	tasks: [],
	running: false,
	driving: false,
};

/** Drops what the bridge's JSON leaves out, so both sides compare as the wire carries them. */
const wire = (value: unknown): unknown =>
	JSON.parse(
		JSON.stringify(value, (_key, field: unknown) =>
			field === '' || field === false ? undefined : field
		)
	);

describe('fold (the cases shared with the bridge)', () => {
	it.each(cases as unknown as Case[])('$name', ({ start, events, want }) => {
		let folded = startFold({ ...empty, ...start });
		for (const event of events) {
			folded = fold(folded, event);
		}
		expect(wire(folded.snap)).toEqual(wire(want));
	});
});

describe('fold', () => {
	it('keeps the newest rows, and keeps streaming into the open row after a trim', () => {
		let folded = startFold(empty);
		for (let seq = 1; seq <= 403; seq++) {
			folded = fold(folded, { seq, kind: 'notice', text: 'n' });
		}
		folded = fold(folded, { seq: 404, kind: 'text', text: 'a' });
		folded = fold(folded, { seq: 405, kind: 'text', text: 'b' });
		expect(folded.snap.history).toHaveLength(400);
		expect(folded.snap.truncated).toBe(true);
		expect(folded.snap.history.at(-1)).toEqual({ role: 'assistant', text: 'ab' });
		expect(folded.snap.seq).toBe(405);
	});

	it('ignores an event kind it does not know', () => {
		const folded = startFold(empty);
		const next = fold(folded, { seq: 1, kind: 'unheard-of' as Event['kind'] });
		expect(next.snap).toEqual({ ...empty, seq: 1 });
	});

	it('keeps output for a call it never saw begin to itself', () => {
		const folded = fold(startFold(empty), {
			seq: 1,
			kind: 'tool_output',
			call_id: 'x',
			text: 'hi',
		});
		expect(folded.snap.history).toEqual([]);
	});

	it('replaces a question that changes and keeps the newest tasks', () => {
		const question = { id: 1, kind: 'approval', head: 'Run it?', options: [] };
		let folded = fold(startFold(empty), { seq: 1, kind: 'question', question });
		folded = fold(folded, {
			seq: 2,
			kind: 'question',
			question: { ...question, head: 'Run this?' },
		});
		expect(folded.snap.questions).toEqual([{ ...question, head: 'Run this?' }]);
		for (let id = 1; id <= 52; id++) {
			folded = fold(folded, { seq: 2 + id, kind: 'task', task: { id } });
		}
		folded = fold(folded, { seq: 60, kind: 'task', task: { id: 52, state: 'done' } });
		expect(folded.snap.tasks).toHaveLength(50);
		expect(folded.snap.tasks[0]).toEqual({ id: 3 });
		expect(folded.snap.tasks.at(-1)).toEqual({ id: 52, state: 'done' });
	});
});

describe('clip', () => {
	it('keeps the tail on a character boundary', () => {
		const got = clip(`${'é'.repeat(16 << 10)}end`);
		expect(new TextEncoder().encode(got).length).toBeLessThanOrEqual(16 << 10);
		expect(got.endsWith('end')).toBe(true);
		expect(got.startsWith('é')).toBe(true);
	});

	it('leaves short output alone', () => {
		expect(clip('ok')).toBe('ok');
	});
});
