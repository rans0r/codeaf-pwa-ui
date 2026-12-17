import { describe, expect, it } from 'vitest';

import { reconcile } from './outbox';
import type { Entry } from './protocol';

const user = (text: string): Entry => ({ role: 'user', text });
const reply: Entry = { role: 'assistant', text: 'ok' };
const outbox = [
	{ id: 1, text: 'continue', unsure: false },
	{ id: 2, text: 'fix it', unsure: false },
];
const unsure = outbox.map((outgoing) => ({ ...outgoing, unsure: true }));

describe('reconcile', () => {
	it('lets go of the oldest sends that end the history, in order', () => {
		expect(reconcile(outbox, [user('continue'), reply], false, false)).toEqual([outbox[1]]);
		expect(reconcile(outbox, [user('continue'), reply, user('fix it')], false, false)).toEqual(
			[]
		);
	});

	it('keeps a send still queued behind a running turn as waiting', () => {
		expect(reconcile(outbox, [user('earlier'), reply], false, false)).toEqual(outbox);
	});

	it('marks a send unsure when its words appear before the latest user row', () => {
		expect(
			reconcile(outbox, [user('continue'), reply, user('something else')], false, false)
		).toEqual([unsure[0], outbox[1]]);
	});

	it('marks what is left unsure when the bridge restarted or rows were trimmed', () => {
		expect(reconcile(outbox, [user('continue')], true, false)).toEqual([unsure[1]]);
		expect(reconcile(outbox, [], false, true)).toEqual(unsure);
	});

	it('keeps a send unsure once it is unsure', () => {
		expect(reconcile(unsure, [], false, false)).toEqual(unsure);
	});
});
