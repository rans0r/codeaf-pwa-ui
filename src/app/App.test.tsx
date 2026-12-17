import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { bench, hello } from '@/tests/bench';

import { App } from './App';

const attached = () => {
	const b = bench();
	render(<App session={b.session} />);
	act(() => {
		b.say(hello);
		b.say({
			type: 'state.snapshot',
			ref: 'r1',
			repo: '/w/beta',
			snapshot: {
				epoch: 'e1',
				seq: 1,
				title: 'Fix the flaky test',
				history: [
					{ role: 'user', text: 'fix the test' },
					{ role: 'tool', tool: 'bash', hint: 'go test', output: 'ok', call_id: 'c1' },
					{ role: 'assistant', text: 'Fixed.' },
				],
				questions: [],
				tasks: [],
				running: false,
				driving: true,
			},
		});
	});
	return b;
};

describe('App', () => {
	it('says it is connecting until the workstation answers', () => {
		const b = bench();
		render(<App session={b.session} />);
		expect(screen.getByText('Connecting to your workstation…')).toBeInTheDocument();
		act(() => {
			b.last().handlers.close();
		});
		expect(
			screen.getByText('Your workstation is out of reach. Trying again…')
		).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
	});

	it('shows the conversation and sends a message', async () => {
		const b = attached();
		const conversation = screen.getByRole('log', { name: 'Conversation' });
		expect(within(conversation).getByText('fix the test')).toBeInTheDocument();
		expect(within(conversation).getByText('Fixed.')).toBeInTheDocument();
		expect(within(conversation).getByText('bash')).toBeInTheDocument();
		expect(screen.getByText('Fix the flaky test')).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'and the docs' } });
		fireEvent.click(screen.getByRole('button', { name: 'Send' }));
		expect(b.sent().at(-1)).toEqual({
			type: 'turn.submit',
			text: 'and the docs',
			mode: 'send',
			ref: 'r2',
		});
		act(() => {
			b.say({ type: 'ack', ref: 'r2' });
		});
		await screen.findByDisplayValue('');
	});

	it('keeps the draft and says why when sending fails', async () => {
		const b = attached();
		fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'hello' } });
		fireEvent.click(screen.getByRole('button', { name: 'Send' }));
		act(() => {
			b.last().handlers.close();
		});
		expect(await screen.findByText(/may still arrive/)).toBeInTheDocument();
		expect(screen.getByText('May not have been sent')).toBeInTheDocument();
		expect(screen.getByLabelText('Message')).toHaveValue('hello');
	});

	it('steers, queues and stops a running turn', async () => {
		const b = attached();
		act(() => {
			b.say({
				type: 'event',
				repo: '/w/beta',
				event: { seq: 2, kind: 'text', text: ' More.' },
			});
		});
		fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'also docs' } });
		fireEvent.click(screen.getByRole('button', { name: 'Queue' }));
		expect(b.sent().at(-1)).toMatchObject({ type: 'turn.submit', mode: 'queue' });
		expect(screen.getByText('Waiting to send')).toBeInTheDocument();
		act(() => {
			b.say({ type: 'error', ref: 'r2', message: 'busy' });
		});
		await screen.findByText('busy');
		fireEvent.click(screen.getByRole('button', { name: 'Steer' }));
		expect(b.sent().at(-1)).toMatchObject({ type: 'turn.submit', mode: 'steer' });
		act(() => {
			b.say({ type: 'ack', ref: 'r3' });
		});
		await waitFor(() => {
			expect(screen.getByRole('button', { name: 'Stop' })).toBeEnabled();
		});
		fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
		expect(b.sent().at(-1)).toMatchObject({ type: 'turn.cancel' });
	});

	it('answers a question with the option chosen', async () => {
		const b = attached();
		act(() => {
			b.say({
				type: 'event',
				repo: '/w/beta',
				event: {
					seq: 2,
					kind: 'question',
					question: {
						id: 4,
						kind: 'approval',
						head: 'Run go test?',
						reason: 'It runs your tests.',
						detail: 'go test ./...',
						options: [
							{ key: 'allow', label: 'Allow' },
							{ key: 'deny', label: 'Deny' },
						],
					},
				},
			});
		});
		const card = screen.getByRole('article', { name: 'Run go test?' });
		fireEvent.click(within(card).getByRole('button', { name: 'Allow' }));
		expect(b.sent().at(-1)).toEqual({
			type: 'question.answer',
			question_id: 4,
			kind: 'approval',
			key: 'allow',
			ref: 'r2',
		});
		act(() => {
			b.say({ type: 'error', ref: 'r2', message: 'already answered' });
		});
		expect(await within(card).findByText('already answered')).toBeInTheDocument();
		fireEvent.click(within(card).getByRole('button', { name: 'Deny' }));
		act(() => {
			b.say({ type: 'ack', ref: 'r3' });
			b.say({
				type: 'event',
				repo: '/w/beta',
				event: { seq: 3, kind: 'question_closed', question_id: 4 },
			});
		});
		expect(screen.queryByRole('article')).not.toBeInTheDocument();
	});

	it('takes the keyboard, switches projects and shows problems', () => {
		const b = attached();
		act(() => {
			b.say({
				type: 'event',
				repo: '/w/beta',
				event: { seq: 2, kind: 'driver', driving: false },
			});
		});
		fireEvent.click(screen.getByRole('button', { name: 'Use this phone as the keyboard' }));
		expect(b.sent().at(-1)).toMatchObject({ type: 'keyboard.take' });
		fireEvent.change(screen.getByLabelText('Project'), { target: { value: '/w/alpha' } });
		expect(b.sent().at(-1)).toMatchObject({ type: 'session.attach', repo: '/w/alpha' });
		act(() => {
			b.say({ type: 'error', code: 'failed', message: 'the engine is slow' });
		});
		expect(screen.getByText('the engine is slow')).toBeInTheDocument();
	});

	it('asks for a reload when the bridge is newer', () => {
		const b = bench();
		render(<App session={b.session} />);
		act(() => {
			b.say({ type: 'hello', version: 2, repos: [{ path: '/w/a', name: 'a', open: true }] });
		});
		expect(screen.getByText(/newer codeaf pwa/)).toBeInTheDocument();
		expect(screen.getByRole('heading', { name: 'a' })).toBeInTheDocument();
	});

	it('keeps what was typed while a message was on its way, and lets Stop through meanwhile', async () => {
		const b = attached();
		act(() => {
			b.say({
				type: 'event',
				repo: '/w/beta',
				event: { seq: 2, kind: 'text', text: ' More.' },
			});
		});
		const box = screen.getByLabelText('Message');
		fireEvent.change(box, { target: { value: 'first' } });
		fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true });
		expect(b.sent().at(-1)).toMatchObject({
			type: 'turn.submit',
			text: 'first',
			mode: 'steer',
		});
		fireEvent.change(box, { target: { value: 'second' } });
		fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
		expect(b.sent().at(-1)).toMatchObject({ type: 'turn.cancel' });
		act(() => {
			b.say({ type: 'ack', ref: 'r2' });
			b.say({ type: 'ack', ref: 'r3' });
		});
		await waitFor(() => {
			expect(screen.getByRole('button', { name: 'Steer' })).toBeEnabled();
		});
		expect(box).toHaveValue('second');
		fireEvent.keyDown(box, { key: 'Enter' });
		expect(b.sent()).toHaveLength(3);
	});

	it('lets go of a message that may not have been sent', async () => {
		const b = attached();
		fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'hello' } });
		fireEvent.click(screen.getByRole('button', { name: 'Send' }));
		act(() => {
			b.last().handlers.close();
		});
		fireEvent.click(await screen.findByRole('button', { name: 'Dismiss “hello”' }));
		expect(screen.queryByText('May not have been sent')).not.toBeInTheDocument();
	});
});
