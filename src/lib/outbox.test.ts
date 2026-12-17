import { describe, expect, it } from 'vitest';

import { reconcile } from './outbox';
import type { Entry } from './protocol';

const user = (text: string): Entry => ({ role: 'user', text });
const reply: Entry = { role: 'assistant', text: 'ok' };
const outbox = [
	{ id: 1, text: 'continue', unsure: false },
	{ id: 2, text: 'fix it', unsure: false },
];

describe('reconcile', () => {
	it('lets go of the oldest sends that end the history, in order', () => {
		expect(reconcile(outbox, [user('continue'), reply])).toEqual([
			{ ...outbox[1], unsure: true },
		]);
		expect(reconcile(outbox, [user('continue'), reply, user('fix it')])).toEqual([]);
	});

	it('keeps a send whose words only appear before the latest user row, as unsure', () => {
		expect(reconcile(outbox, [user('continue'), reply, user('something else')])).toEqual(
			outbox.map((outgoing) => ({ ...outgoing, unsure: true }))
		);
	});

	it('marks what is left unsure, since the events in between were missed', () => {
		expect(reconcile(outbox, [user('continue')])).toEqual([{ ...outbox[1], unsure: true }]);
	});
});
