import { describe, expect, it } from 'vitest';

import { bench, hello } from '@/tests/bench';

import { arrived } from './outbox';
import type { Snapshot } from './protocol';
import { codeOf } from './session';

const snapshot = (change: Partial<Snapshot> = {}): Snapshot => ({
	epoch: 'e1',
	seq: 3,
	history: [],
	questions: [],
	tasks: [],
	running: false,
	driving: true,
	settings: { model: 'model-a', effort: 'auto', effort_supported: true },
	...change,
});

const attached = (tag?: string) => {
	const b = bench(undefined, tag);
	b.say(hello);
	const attach = b.sent()[0];
	b.say({ type: 'state.snapshot', ref: attach?.ref, repo: '/w/beta', snapshot: snapshot() });
	return b;
};

describe('session: quick actions', () => {
	it('sends each action with its fields and settles on ack', async () => {
		const b = attached();
		const effort = b.session.setEffort('high');
		const model = b.session.setModel('model-b');
		const rewound = b.session.rewindTo(4);
		const task = b.session.startTask('solo fix the docs');
		const respond = b.session.respond(9, 'always_allow');
		expect(b.sent().slice(1)).toEqual([
			{ type: 'settings.effort', effort: 'high', ref: 'r2' },
			{ type: 'settings.model', model: 'model-b', ref: 'r3' },
			{ type: 'rewind.to', index: 4, ref: 'r4' },
			{ type: 'task.start', brief: 'solo fix the docs', ref: 'r5' },
			{ type: 'approval.respond', approval_id: 9, decision: 'always_allow', ref: 'r6' },
		]);
		['r2', 'r3', 'r4', 'r5', 'r6'].forEach((ref) => {
			b.say({ type: 'ack', ref, repo: '/w/beta' });
		});
		await expect(Promise.all([effort, model, rewound, task, respond])).resolves.toEqual([
			undefined,
			undefined,
			undefined,
			undefined,
			undefined,
		]);
	});

	it('rejects with the bridge message for busy, unsupported and bad requests', async () => {
		const b = attached();
		const effort = b.session.setEffort('max');
		const rewound = b.session.rewindTo(2);
		const model = b.session.setModel('auto');
		b.say({ type: 'error', ref: 'r2', code: 'unsupported', message: 'no effort dial' });
		b.say({ type: 'error', ref: 'r3', code: 'busy', message: 'a turn is running' });
		b.say({ type: 'error', ref: 'r4', code: 'bad_request', message: 'pick a model' });
		await expect(effort).rejects.toThrow('no effort dial');
		await expect(rewound).rejects.toThrow('a turn is running');
		await expect(model).rejects.toThrow('pick a model');
		expect(b.session.state().problem).toBeUndefined();
	});

	it('lists rewind points by ref, and fails them on error or a drop', async () => {
		const b = attached();
		const first = b.session.rewindPoints();
		const second = b.session.rewindPoints();
		expect(b.sent().slice(1)).toEqual([
			{ type: 'rewind.list', ref: 'r2' },
			{ type: 'rewind.list', ref: 'r3' },
		]);
		const points = [
			{ index: 1, label: 'fix the test', said: 'fix the test' },
			{ index: 3, label: 'and the docs' },
		];
		b.say({ type: 'rewind.points', ref: 'r3', repo: '/w/beta', points });
		b.say({ type: 'rewind.points', ref: 'r2', repo: '/w/beta', points: [] });
		await expect(second).resolves.toEqual(points);
		await expect(first).resolves.toEqual([]);
		const acked = b.session.rewindPoints();
		b.say({ type: 'ack', ref: 'r4' });
		await expect(acked).resolves.toEqual([]);
		const refused = b.session.rewindPoints();
		b.say({ type: 'error', ref: 'r5', code: 'failed', message: 'no transcript' });
		await expect(refused).rejects.toThrow('no transcript');
		const dropped = b.session.rewindPoints();
		b.last().handlers.close();
		await expect(dropped).rejects.toThrow('The connection dropped.');
		await expect(b.session.rewindPoints()).rejects.toThrow('Not connected');
	});

	it('reattaches after a rewind and takes the new epoch', async () => {
		const b = attached();
		const rewound = b.session.rewindTo(1);
		b.say({ type: 'ack', ref: 'r2' });
		await rewound;
		b.say({ type: 'error', repo: '/w/beta', code: 'resync', message: 'rewound' });
		expect(b.sent().at(-1)).toEqual({
			type: 'session.attach',
			repo: '/w/beta',
			epoch: 'e1',
			last_seq: 3,
			ref: 'r3',
		});
		b.say({
			type: 'state.snapshot',
			ref: 'r3',
			repo: '/w/beta',
			snapshot: snapshot({ epoch: 'e2', seq: 0 }),
		});
		expect(b.session.state().folded?.snap.epoch).toBe('e2');
	});

	it('waits for the snapshot a rewind brings before anything is sent', async () => {
		const b = attached();
		expect(b.session.state().rewound).toBe(false);
		const rewound = b.session.rewindTo(1);
		b.say({ type: 'ack', ref: 'r2' });
		await rewound;
		expect(b.session.state().rewound).toBe(true);
		b.say({ type: 'state.snapshot', repo: '/w/beta', snapshot: snapshot({ epoch: 'e2' }) });
		expect(b.session.state().rewound).toBe(false);
		// A snapshot that comes before the answer has already ended the wait.
		const again = b.session.rewindTo(1);
		b.say({ type: 'state.snapshot', repo: '/w/beta', snapshot: snapshot({ epoch: 'e3' }) });
		b.say({ type: 'ack', ref: 'r3' });
		await again;
		expect(b.session.state().rewound).toBe(false);
	});

	it('gives a refusal the bridge code', async () => {
		const b = attached();
		const rewound = b.session.rewindTo(7).catch(codeOf);
		const model = b.session.setModel('x').catch(codeOf);
		b.say({ type: 'error', ref: 'r2', code: 'bad_request', message: 'gone' });
		b.say({ type: 'error', ref: 'r3', message: 'no code' });
		await expect(rewound).resolves.toBe('bad_request');
		await expect(model).resolves.toBeUndefined();
		expect(codeOf(new Error('plain'))).toBeUndefined();
		expect(codeOf(new Error('odd', { cause: 'busy' }))).toBeUndefined();
		expect(codeOf('busy')).toBeUndefined();
	});

	it('keeps settings from the snapshot and replaces them on a settings event', () => {
		const b = attached();
		b.say({
			type: 'event',
			repo: '/w/beta',
			event: { seq: 4, kind: 'settings', settings: { effort_supported: false } },
		});
		expect(b.session.state().folded?.snap.settings).toEqual({ effort_supported: false });
	});

	it('makes refs its own when given a tag', () => {
		const b = attached('a1b2');
		expect(b.sent()[0]).toMatchObject({ ref: 'a1b2-r1' });
		void b.session.take();
		expect(b.sent().at(-1)).toEqual({ type: 'keyboard.take', ref: 'a1b2-r2' });
	});
});

describe('session: the outbox by ref', () => {
	it('lets go of exactly the send a said names, even among the same words', async () => {
		const b = attached();
		b.say({
			type: 'event',
			repo: '/w/beta',
			event: { seq: 4, kind: 'text', text: 'working' },
		});
		const one = b.session.submit('continue', 'queue');
		const two = b.session.submit('continue', 'queue');
		b.say({ type: 'ack', ref: 'r2' });
		b.say({ type: 'ack', ref: 'r3' });
		await Promise.all([one, two]);
		const ids = () => b.session.state().outbox.map((sent) => sent.id);
		expect(ids()).toEqual([1, 2]);
		b.say({
			type: 'event',
			repo: '/w/beta',
			event: { seq: 5, kind: 'said', ref: 'r3', text: 'continue' },
		});
		expect(ids()).toEqual([1]);
		b.say({
			type: 'event',
			repo: '/w/beta',
			event: { seq: 6, kind: 'said', ref: 'other-r3', text: 'continue' },
		});
		expect(ids()).toEqual([1]);
		b.say({
			type: 'event',
			repo: '/w/beta',
			event: { seq: 7, kind: 'said', text: 'continue' },
		});
		expect(ids()).toEqual([]);
	});
});

describe('arrived', () => {
	const outbox = [
		{ id: 1, text: 'go', ref: 'r1', unsure: false },
		{ id: 2, text: 'go', ref: 'r2', unsure: false },
		{ id: 3, text: 'go', unsure: true },
	];

	it('matches the ref when there is one, and the words when not', () => {
		expect(arrived(outbox, 'go', 'r2').map((sent) => sent.id)).toEqual([1, 3]);
		expect(arrived(outbox, 'go', 'r9')).toBe(outbox);
		expect(arrived(outbox, 'go', '').map((sent) => sent.id)).toEqual([2, 3]);
		expect(arrived(outbox, 'go').map((sent) => sent.id)).toEqual([2, 3]);
	});
});
