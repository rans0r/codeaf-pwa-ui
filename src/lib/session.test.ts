import { describe, expect, it } from 'vitest';

import { bench, hello } from '@/tests/bench';

import type { Snapshot } from './protocol';

const snapshot = (change: Partial<Snapshot> = {}): Snapshot => ({
	epoch: 'e1',
	seq: 3,
	history: [{ role: 'user', text: 'hi' }],
	questions: [],
	tasks: [],
	running: false,
	driving: true,
	...change,
});

describe('session', () => {
	it('attaches to the open project after hello and shows its snapshot', () => {
		const b = bench();
		expect(b.session.state().status).toBe('connecting');
		b.say(hello);
		expect(b.session.state()).toMatchObject({
			status: 'online',
			login: 'david@',
			repo: '/w/beta',
		});
		expect(b.sent()).toEqual([{ type: 'session.attach', repo: '/w/beta', ref: 'r1' }]);
		b.say({ type: 'state.snapshot', ref: 'r1', repo: '/w/beta', snapshot: snapshot() });
		expect(b.session.state().folded?.snap.history).toEqual([{ role: 'user', text: 'hi' }]);
	});

	it('goes back to the project it showed last', () => {
		const b = bench('/w/alpha');
		b.say(hello);
		expect(b.sent()[0]).toMatchObject({ repo: '/w/alpha' });
	});

	it('folds events in order and reattaches where it left off after a gap', () => {
		const b = bench();
		b.say(hello);
		b.say({ type: 'state.snapshot', ref: 'r1', repo: '/w/beta', snapshot: snapshot() });
		b.say({ type: 'event', repo: '/w/beta', event: { seq: 3, kind: 'notice', text: 'old' } });
		b.say({ type: 'event', repo: '/w/beta', event: { seq: 4, kind: 'text', text: 'yo' } });
		expect(b.session.state().folded?.snap).toMatchObject({ seq: 4, running: true });
		b.say({ type: 'event', repo: '/w/other', event: { seq: 5, kind: 'text', text: '!' } });
		expect(b.session.state().folded?.snap.seq).toBe(4);
		b.say({ type: 'event', repo: '/w/beta', event: { seq: 9, kind: 'text', text: '!' } });
		expect(b.sent().at(-1)).toEqual({
			type: 'session.attach',
			repo: '/w/beta',
			epoch: 'e1',
			last_seq: 4,
			ref: 'r2',
		});
	});

	it('reconnects with backoff and picks up with epoch and last seq', () => {
		const b = bench();
		b.say(hello);
		b.say({ type: 'state.snapshot', ref: 'r1', repo: '/w/beta', snapshot: snapshot() });
		const pending = b.session.submit('go', 'send');
		b.last().handlers.close();
		expect(b.session.state().status).toBe('offline');
		b.advance(499);
		expect(b.links).toHaveLength(1);
		b.advance(1);
		expect(b.links).toHaveLength(2);
		b.last().handlers.close();
		b.advance(999);
		expect(b.links).toHaveLength(2);
		b.advance(1);
		expect(b.links).toHaveLength(3);
		b.say(hello);
		expect(b.sent()).toEqual([
			{ type: 'session.attach', repo: '/w/beta', epoch: 'e1', last_seq: 3, ref: 'r3' },
		]);
		expect(b.session.state().outbox).toEqual([{ id: 1, text: 'go', ref: 'r2', unsure: true }]);
		return expect(pending).rejects.toThrow('may still arrive');
	});

	it('lets go of a message it is unsure about when it arrives or is dismissed', async () => {
		const b = bench();
		b.say(hello);
		b.say({ type: 'state.snapshot', ref: 'r1', repo: '/w/beta', snapshot: snapshot() });
		const first = b.session.submit('one', 'send').catch(() => undefined);
		const second = b.session.submit('two', 'send').catch(() => undefined);
		const stopped = b.session.stop();
		b.last().handlers.close();
		await first;
		await second;
		await expect(stopped).rejects.toThrow('The connection dropped.');
		expect(b.session.state().outbox.map((sent) => sent.unsure)).toEqual([true, true]);
		b.advance(500);
		b.say(hello);
		b.say({ type: 'ack', ref: 'r5' });
		b.say({ type: 'event', repo: '/w/beta', event: { seq: 4, kind: 'said', text: 'one' } });
		expect(b.session.state().outbox).toEqual([{ id: 2, text: 'two', ref: 'r3', unsure: true }]);
		b.session.dismiss(2);
		expect(b.session.state().outbox).toEqual([]);
	});

	it('ignores a closed link once a newer one is open', () => {
		const b = bench();
		b.say(hello);
		const first = b.last();
		b.advance(25_000);
		b.advance(5_000);
		expect(first.closed).toBe(true);
		expect(b.session.state().status).toBe('offline');
		b.advance(500);
		expect(b.links).toHaveLength(2);
		first.handlers.close();
		first.handlers.message(JSON.stringify(hello));
		expect(b.session.state().status).toBe('connecting');
	});

	it('gives up on a link that never says hello', () => {
		const b = bench();
		b.advance(10_000);
		expect(b.last().closed).toBe(true);
		expect(b.session.state().status).toBe('offline');
	});

	it('checks the link when the app comes back while online', () => {
		const b = bench();
		b.say(hello);
		b.session.wake();
		expect(b.sent().at(-1)).toEqual({ type: 'ping' });
		b.advance(5_000);
		expect(b.last().closed).toBe(true);
	});

	it('checks an idle link and keeps it when the pong comes', () => {
		const b = bench();
		b.say(hello);
		b.advance(25_000);
		expect(b.sent().at(-1)).toEqual({ type: 'ping' });
		b.say({ type: 'pong' });
		b.advance(5_000);
		expect(b.last().closed).toBe(false);
		expect(b.session.state().status).toBe('online');
	});

	it('opens at once when the app comes back while offline', () => {
		const b = bench();
		b.last().handlers.close();
		b.session.wake();
		expect(b.links).toHaveLength(2);
		b.session.wake();
		expect(b.links).toHaveLength(2);
	});

	it('settles actions by ref, and shows refusals nobody waits on', async () => {
		const b = bench();
		await expect(b.session.take()).rejects.toThrow('Not connected');
		b.say(hello);
		b.say({ type: 'state.snapshot', ref: 'r1', repo: '/w/beta', snapshot: snapshot() });
		const sent = b.session.submit('fix it', 'steer');
		const stopped = b.session.stop();
		const answered = b.session.answer(
			{ id: 7, kind: 'approval', head: 'Run?', options: [] },
			'allow'
		);
		const taken = b.session.take();
		expect(b.sent().slice(1)).toEqual([
			{ type: 'turn.submit', text: 'fix it', mode: 'steer', ref: 'r2' },
			{ type: 'turn.cancel', ref: 'r3' },
			{ type: 'question.answer', question_id: 7, kind: 'approval', key: 'allow', ref: 'r4' },
			{ type: 'keyboard.take', ref: 'r5' },
		]);
		b.say({ type: 'ack', ref: 'r2' });
		b.say({ type: 'error', ref: 'r3', code: 'failed', message: 'nothing to stop' });
		b.say({ type: 'ack', ref: 'r4' });
		b.say({ type: 'error', ref: 'r5' });
		await expect(sent).resolves.toBeUndefined();
		await expect(stopped).rejects.toThrow('nothing to stop');
		await expect(answered).resolves.toBeUndefined();
		await expect(taken).rejects.toThrow('The bridge refused that.');
		b.say({ type: 'error', code: 'failed', message: 'odd' });
		expect(b.session.state().problem).toBe('odd');
	});

	it('reattaches when the bridge says to catch up or the engine stopped', () => {
		const b = bench();
		b.say(hello);
		b.say({ type: 'state.snapshot', ref: 'r1', repo: '/w/beta', snapshot: snapshot() });
		b.say({ type: 'error', repo: '/w/beta', code: 'resync', message: 'catching up' });
		b.say({ type: 'error', repo: '/w/beta', code: 'resync', message: 'catching up' });
		expect(b.sent()).toHaveLength(2);
		expect(b.sent().at(-1)).toMatchObject({ type: 'session.attach', epoch: 'e1', last_seq: 3 });
		b.say({ type: 'ack', ref: 'r2' });
		b.say({ type: 'error', repo: '/w/beta', code: 'engine_stopped', message: 'stopped' });
		expect(b.sent()).toHaveLength(2);
		expect(b.session.state().problem).toBe('The engine stopped. Starting it again…');
		b.advance(500);
		expect(b.sent()).toHaveLength(3);
		b.say({ type: 'state.snapshot', ref: 'r3', repo: '/w/beta', snapshot: snapshot() });
		return Promise.resolve().then(() => {
			expect(b.session.state().problem).toBeUndefined();
		});
	});

	it('stops retrying when the bridge no longer offers the project', () => {
		const b = bench();
		b.say(hello);
		b.say({
			type: 'error',
			ref: 'r1',
			repo: '/w/beta',
			code: 'not_offered',
			message: 'not offered',
		});
		return Promise.resolve().then(() => {
			expect(b.session.state().problem).toBe('not offered');
			b.advance(60_000);
			expect(b.sent().filter((action) => action.type === 'session.attach')).toHaveLength(1);
		});
	});

	it('remembers a project picked while offline and opens it on reconnect', () => {
		const b = bench();
		b.say(hello);
		b.say({ type: 'state.snapshot', ref: 'r1', repo: '/w/beta', snapshot: snapshot() });
		b.last().handlers.close();
		b.session.choose('/w/alpha');
		expect(b.session.state()).toMatchObject({
			repo: '/w/alpha',
			folded: undefined,
			outbox: [],
		});
		b.advance(500);
		b.say(hello);
		expect(b.sent().find((action) => action.type === 'session.attach')).toMatchObject({
			repo: '/w/alpha',
		});
	});

	it('waits longer each time the engine stops again, and starts over once it stays up', () => {
		const b = bench();
		b.say(hello);
		const stop = (ref: string) => {
			b.say({ type: 'state.snapshot', ref, repo: '/w/beta', snapshot: snapshot() });
			b.say({ type: 'error', repo: '/w/beta', code: 'engine_stopped', message: 'stopped' });
		};
		stop('r1');
		b.advance(500);
		expect(b.sent()).toHaveLength(2);
		stop('r2');
		b.advance(999);
		expect(b.sent()).toHaveLength(2);
		b.advance(1);
		expect(b.sent()).toHaveLength(3);
		b.say({ type: 'state.snapshot', ref: 'r3', repo: '/w/beta', snapshot: snapshot() });
		b.advance(30_000);
		b.say({ type: 'error', repo: '/w/beta', code: 'engine_stopped', message: 'stopped' });
		b.advance(500);
		expect(b.sent()).toHaveLength(4);
	});

	it('tries a refused attach again after a wait', () => {
		const b = bench();
		b.say(hello);
		b.say({ type: 'error', ref: 'r1', repo: '/w/beta', code: 'failed', message: 'no engine' });
		return Promise.resolve().then(() => {
			expect(b.session.state().problem).toBe('no engine');
			b.advance(500);
			expect(b.sent()).toEqual([
				{ type: 'session.attach', repo: '/w/beta', ref: 'r1' },
				{ type: 'session.attach', repo: '/w/beta', ref: 'r2' },
			]);
		});
	});

	it('sends one catch-up for a gap, however many events follow it', () => {
		const b = bench();
		b.say(hello);
		b.say({ type: 'state.snapshot', ref: 'r1', repo: '/w/beta', snapshot: snapshot() });
		for (const seq of [6, 7, 8, 9]) {
			b.say({ type: 'event', repo: '/w/beta', event: { seq, kind: 'text', text: 'x' } });
		}
		expect(b.sent()).toHaveLength(2);
	});

	it('keeps trying when opening a socket throws, and skips frames it cannot read', () => {
		const b = bench();
		b.last().handlers.message('not json');
		b.failNext();
		b.last().handlers.close();
		b.advance(500);
		expect(b.session.state().status).toBe('offline');
		b.advance(1000);
		expect(b.session.state().status).toBe('connecting');
	});

	it('switches projects, remembers the choice and starts the new one fresh', async () => {
		const b = bench();
		b.say(hello);
		b.say({ type: 'state.snapshot', ref: 'r1', repo: '/w/beta', snapshot: snapshot() });
		b.session.choose('/w/alpha');
		expect(b.saved).toEqual(['/w/alpha']);
		expect(b.session.state()).toMatchObject({ repo: '/w/alpha', folded: undefined });
		expect(b.sent().at(-1)).toEqual({ type: 'session.attach', repo: '/w/alpha', ref: 'r2' });
		b.say({ type: 'state.snapshot', ref: 'r1', repo: '/w/beta', snapshot: snapshot() });
		expect(b.session.state().folded).toBeUndefined();
		b.say({ type: 'error', ref: 'r2', repo: '/w/alpha', code: 'not_offered', message: 'no' });
		await Promise.resolve();
		expect(b.session.state().problem).toBe('no');
	});

	it('tells when the bridge speaks a newer wire or offers no projects', () => {
		const b = bench();
		b.say({ type: 'hello', version: 2 });
		expect(b.session.state()).toMatchObject({
			outdated: true,
			problem: 'Your workstation offers no projects.',
		});
	});

	it('notifies subscribers until they leave, and stays closed when closed', () => {
		const b = bench();
		const seen: string[] = [];
		const leave = b.session.subscribe(() => {
			seen.push(b.session.state().status);
		});
		b.say(hello);
		leave();
		b.session.close();
		b.advance(60_000);
		b.session.wake();
		expect(seen).toEqual(['online', 'online']);
		expect(b.links).toHaveLength(1);
		expect(b.session.state().status).toBe('offline');
	});

	it('holds a message in the outbox until its turn opens, or it fails', async () => {
		const b = bench();
		b.say(hello);
		b.say({
			type: 'state.snapshot',
			ref: 'r1',
			repo: '/w/beta',
			snapshot: snapshot({ running: true }),
		});
		const texts = () => b.session.state().outbox.map((sent) => sent.text);
		await expect(b.session.submit('  \n', 'send')).rejects.toThrow('nothing to send');
		const queued = b.session.submit('next \n', 'queue');
		const again = b.session.submit('next', 'queue');
		const refused = b.session.submit('next', 'send');
		expect(b.sent().at(-3)).toMatchObject({ text: 'next' });
		expect(texts()).toEqual(['next', 'next', 'next']);
		b.say({ type: 'ack', ref: 'r2' });
		b.say({ type: 'ack', ref: 'r3' });
		b.say({ type: 'error', ref: 'r4', message: 'refused' });
		await queued;
		await again;
		await expect(refused).rejects.toThrow('refused');
		expect(b.session.state().outbox.map((sent) => sent.id)).toEqual([1, 2]);
		b.say({ type: 'event', repo: '/w/beta', event: { seq: 4, kind: 'said', text: 'next' } });
		expect(b.session.state().outbox.map((sent) => sent.id)).toEqual([2]);
		b.say({ type: 'error', repo: '/w/beta', code: 'resync', message: 'catching up' });
		b.say({
			type: 'state.snapshot',
			ref: 'r5',
			repo: '/w/beta',
			snapshot: snapshot({ seq: 6, history: [{ role: 'user', text: 'other' }] }),
		});
		expect(texts()).toEqual(['next']);
		b.say({ type: 'error', repo: '/w/beta', code: 'resync', message: 'catching up' });
		b.say({
			type: 'state.snapshot',
			ref: 'r6',
			repo: '/w/beta',
			snapshot: snapshot({ seq: 7, history: [{ role: 'user', text: 'next' }] }),
		});
		expect(texts()).toEqual([]);
	});

	it('settles a waiting message on a snapshot only as far as the snapshot can tell', async () => {
		const b = bench();
		b.say(hello);
		b.say({
			type: 'state.snapshot',
			ref: 'r1',
			repo: '/w/beta',
			snapshot: snapshot({ running: true }),
		});
		const queued = b.session.submit('next', 'queue');
		b.say({ type: 'ack', ref: 'r2' });
		await queued;
		const unsure = () => b.session.state().outbox.map((sent) => sent.unsure);
		b.say({ type: 'error', repo: '/w/beta', code: 'resync', message: 'catching up' });
		b.say({
			type: 'state.snapshot',
			ref: 'r3',
			repo: '/w/beta',
			snapshot: snapshot({ running: true }),
		});
		expect(unsure()).toEqual([false]);
		b.say({ type: 'error', repo: '/w/beta', code: 'resync', message: 'catching up' });
		b.say({
			type: 'state.snapshot',
			ref: 'r4',
			repo: '/w/beta',
			snapshot: snapshot({ epoch: 'e2', running: true }),
		});
		expect(unsure()).toEqual([true]);
	});

	it('marks waiting messages unsure when the project is no longer offered', async () => {
		const b = bench();
		b.say(hello);
		b.say({
			type: 'state.snapshot',
			ref: 'r1',
			repo: '/w/beta',
			snapshot: snapshot({ running: true }),
		});
		const queued = b.session.submit('next', 'queue');
		b.say({ type: 'ack', ref: 'r2' });
		await queued;
		b.say({ type: 'error', repo: '/w/beta', code: 'resync', message: 'catching up' });
		b.say({ type: 'error', ref: 'r3', repo: '/w/beta', code: 'not_offered', message: 'gone' });
		await Promise.resolve();
		expect(b.session.state().outbox.map((sent) => sent.unsure)).toEqual([true]);
	});

	it('does not drop a queued copy when the same words fail to send', async () => {
		const b = bench();
		b.say(hello);
		b.say({ type: 'state.snapshot', ref: 'r1', repo: '/w/beta', snapshot: snapshot() });
		const queued = b.session.submit('continue', 'queue');
		b.say({ type: 'ack', ref: 'r2' });
		await queued;
		b.last().handlers.close();
		await expect(b.session.submit('continue', 'queue')).rejects.toThrow('Not connected');
		expect(b.session.state().outbox).toEqual([
			{ id: 1, text: 'continue', ref: 'r2', unsure: false },
		]);
	});
});
