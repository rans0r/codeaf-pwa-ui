import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { RewindPoint, Snapshot } from '@/lib/protocol';
import { bench, hello } from '@/tests/bench';

import { App } from './App';

const snapshot = (change: Partial<Snapshot> = {}): Snapshot => ({
	epoch: 'e1',
	seq: 1,
	history: [{ role: 'user', text: 'fix the test' }],
	questions: [],
	tasks: [],
	running: false,
	driving: true,
	settings: { model: 'model-a', effort: 'medium', effort_supported: true },
	...change,
});

const attached = () => {
	const b = bench();
	render(<App session={b.session} />);
	act(() => {
		b.say(hello);
		b.say({ type: 'state.snapshot', ref: 'r1', repo: '/w/beta', snapshot: snapshot() });
	});
	return b;
};

const chip = (name: RegExp) =>
	within(screen.getByRole('group', { name: 'Quick actions' })).getByRole('button', { name });

const composer = () => screen.getByLabelText('Message', { selector: 'textarea' });

const points: readonly RewindPoint[] = [
	{ index: 1, label: 'fix the test', said: 'fix the test' },
	{ index: 3, label: 'and the docs', said: 'and the docs\nplease' },
];

/** Opens the rewind sheet and answers its list with `ref`. */
const opened = async (b: ReturnType<typeof bench>, listed = points, ref = 'r2') => {
	fireEvent.click(chip(/^Rewind/));
	const sheet = screen.getByRole('dialog', { name: 'Rewind' });
	act(() => {
		b.say({ type: 'rewind.points', ref, repo: '/w/beta', points: listed });
	});
	await within(sheet).findByRole('list', { name: 'Messages, newest first' });
	return sheet;
};

const row = (sheet: HTMLElement, name: string) =>
	within(sheet).getAllByRole('button', { name })[0] as HTMLElement;

describe('the rewind sheet', () => {
	it('lists points newest first and puts the chosen one back in the composer', async () => {
		const b = attached();
		const opener = chip(/^Rewind/);
		fireEvent.click(opener);
		expect(b.sent().at(-1)).toEqual({ type: 'rewind.list', ref: 'r2' });
		const sheet = screen.getByRole('dialog', { name: 'Rewind' });
		expect(within(sheet).getByRole('status')).toHaveTextContent('Loading');
		act(() => {
			b.say({ type: 'rewind.points', ref: 'r2', repo: '/w/beta', points });
		});
		const list = await within(sheet).findByRole('list', { name: 'Messages, newest first' });
		const rows = within(list).getAllByRole('button');
		expect(rows.map((one) => one.textContent)).toEqual(['and the docs', 'fix the test']);
		fireEvent.click(rows[0] as HTMLElement);
		expect(
			within(sheet).getByText('Rewind to here? Everything after it is dropped.')
		).toHaveFocus();
		expect(within(sheet).queryByText(/too long/)).not.toBeInTheDocument();
		fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));
		// Cancel gives focus back to the row it came from.
		expect(row(sheet, 'and the docs')).toHaveFocus();
		fireEvent.click(row(sheet, 'and the docs'));
		fireEvent.click(within(sheet).getByRole('button', { name: 'Rewind' }));
		expect(b.sent().at(-1)).toEqual({ type: 'rewind.to', index: 3, ref: 'r3' });
		expect(within(sheet).getByRole('status')).toHaveTextContent('Rewinding');
		act(() => {
			b.say({ type: 'ack', ref: 'r3' });
		});
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		});
		expect(composer()).toHaveValue('and the docs\nplease');
		// Until the rewound conversation arrives there is nothing to send to, and the
		// chip that opened the sheet is disabled, so focus goes to the composer.
		expect(opener).toBeDisabled();
		// Focus comes back as the sheet's effects are cleaned up, which can land just after it is gone.
		await waitFor(() => {
			expect(composer()).toHaveFocus();
		});
		expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
		expect(composer()).toHaveAttribute('placeholder', 'Catching up after the rewind…');
		act(() => {
			b.say({ type: 'error', repo: '/w/beta', code: 'resync', message: 'rewound' });
		});
		expect(b.sent().at(-1)).toMatchObject({ type: 'session.attach', ref: 'r4' });
		act(() => {
			b.say({
				type: 'state.snapshot',
				ref: 'r4',
				repo: '/w/beta',
				snapshot: snapshot({ epoch: 'e2', seq: 0 }),
			});
		});
		expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
		expect(opener).toBeEnabled();
		expect(composer()).toHaveAttribute('placeholder', 'Ask codeaf, or type / for commands…');
	});

	it('says why it could not load, and tries again', async () => {
		const b = attached();
		fireEvent.click(chip(/^Rewind/));
		const sheet = screen.getByRole('dialog', { name: 'Rewind' });
		act(() => {
			b.say({ type: 'error', ref: 'r2', code: 'failed', message: 'no transcript' });
		});
		expect(await within(sheet).findByRole('alert')).toHaveTextContent('no transcript');
		fireEvent.click(within(sheet).getByRole('button', { name: 'Try again' }));
		expect(b.sent().at(-1)).toEqual({ type: 'rewind.list', ref: 'r3' });
		act(() => {
			b.say({ type: 'error', ref: 'r2', message: 'late' });
			b.say({ type: 'rewind.points', ref: 'r3', points: [] });
		});
		expect(await within(sheet).findByText('Nothing to rewind to yet.')).toBeInTheDocument();
	});

	it('holds back while a turn runs, reads the list again when it ends, and shows a busy refusal', async () => {
		const b = attached();
		const sheet = await opened(b);
		fireEvent.click(row(sheet, 'fix the test'));
		act(() => {
			b.say({ type: 'event', repo: '/w/beta', event: { seq: 2, kind: 'text', text: 'hm' } });
		});
		expect(within(sheet).getByRole('button', { name: 'Rewind' })).toBeDisabled();
		fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));
		expect(within(sheet).getByText(/Stop it before rewinding/)).toBeInTheDocument();
		// The row it came from is disabled, so focus goes to the sheet.
		expect(row(sheet, 'fix the test')).toBeDisabled();
		expect(sheet).toHaveFocus();
		act(() => {
			b.say({ type: 'event', repo: '/w/beta', event: { seq: 3, kind: 'turn_done' } });
		});
		expect(b.sent().at(-1)).toEqual({ type: 'rewind.list', ref: 'r3' });
		act(() => {
			b.say({ type: 'rewind.points', ref: 'r3', points });
		});
		fireEvent.click(await within(sheet).findByRole('button', { name: 'fix the test' }));
		fireEvent.click(within(sheet).getByRole('button', { name: 'Rewind' }));
		act(() => {
			b.say({ type: 'error', ref: 'r4', code: 'busy', message: 'a turn is running' });
		});
		expect(await within(sheet).findByRole('alert')).toHaveTextContent('a turn is running');
		expect(composer()).toHaveValue('');
	});

	it('reads the list again and drops the chosen point when the epoch changes', async () => {
		const b = attached();
		const sheet = await opened(b);
		fireEvent.click(row(sheet, 'and the docs'));
		expect(within(sheet).getByRole('button', { name: 'Rewind' })).toBeInTheDocument();
		act(() => {
			b.say({
				type: 'state.snapshot',
				repo: '/w/beta',
				snapshot: snapshot({ epoch: 'e2', seq: 0 }),
			});
		});
		expect(b.sent().at(-1)).toEqual({ type: 'rewind.list', ref: 'r3' });
		expect(within(sheet).queryByRole('button', { name: 'Rewind' })).not.toBeInTheDocument();
		expect(within(sheet).getByRole('status')).toHaveTextContent('Loading');
		act(() => {
			b.say({ type: 'rewind.points', ref: 'r3', points: points.slice(0, 1) });
		});
		expect(
			await within(sheet).findByRole('button', { name: 'fix the test' })
		).toBeInTheDocument();
		expect(within(sheet).queryByRole('button', { name: 'and the docs' })).toBeNull();
	});

	it('reads the list again when the point is gone', async () => {
		const b = attached();
		const sheet = await opened(b);
		fireEvent.click(row(sheet, 'and the docs'));
		fireEvent.click(within(sheet).getByRole('button', { name: 'Rewind' }));
		act(() => {
			b.say({
				type: 'error',
				ref: 'r3',
				code: 'bad_request',
				message: '3 is not a rewind point.',
			});
		});
		const alert = await within(sheet).findByRole('alert');
		expect(alert).toHaveTextContent('3 is not a rewind point. The list has been read again.');
		expect(alert).toHaveFocus();
		expect(b.sent().at(-1)).toEqual({ type: 'rewind.list', ref: 'r4' });
		act(() => {
			b.say({ type: 'rewind.points', ref: 'r4', points: points.slice(0, 1) });
		});
		fireEvent.click(await within(sheet).findByRole('button', { name: 'fix the test' }));
		expect(within(sheet).queryByRole('alert')).not.toBeInTheDocument();
	});

	it('says when a message is too long to come back', async () => {
		const b = attached();
		const sheet = await opened(b, [{ index: 2, label: 'a long paste…' }]);
		fireEvent.click(row(sheet, 'a long paste…'));
		expect(
			within(sheet).getByText('This message is too long to put back in the composer.')
		).toBeInTheDocument();
		fireEvent.click(within(sheet).getByRole('button', { name: 'Rewind' }));
		act(() => {
			b.say({ type: 'ack', ref: 'r3' });
		});
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		});
		expect(composer()).toHaveValue('');
	});

	const notice = () => screen.queryByRole('region', { name: /You went back to this message/ });

	it('puts the message back even when the sheet was closed before the rewind ended', async () => {
		const b = attached();
		const sheet = await opened(b);
		fireEvent.click(row(sheet, 'and the docs'));
		fireEvent.click(within(sheet).getByRole('button', { name: 'Rewind' }));
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		act(() => {
			b.say({ type: 'ack', ref: 'r3' });
		});
		await waitFor(() => {
			expect(composer()).toHaveValue('and the docs\nplease');
		});
		expect(notice()).not.toBeInTheDocument();
	});

	it('keeps a draft written after the sheet closed, and shows the message above the composer', async () => {
		const b = attached();
		const opener = chip(/^Rewind/);
		const sheet = await opened(b);
		fireEvent.click(row(sheet, 'and the docs'));
		fireEvent.click(within(sheet).getByRole('button', { name: 'Rewind' }));
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		expect(opener).toHaveFocus();
		fireEvent.change(composer(), { target: { value: 'something new' } });
		fireEvent.click(chip(/^Task/));
		act(() => {
			b.say({ type: 'ack', ref: 'r3' });
		});
		const shown = await screen.findByRole('region', { name: /You went back to this message/ });
		expect(within(shown).getByText(/and the docs\s+please/)).toBeInTheDocument();
		expect(within(shown).queryByText('(shortened)')).not.toBeInTheDocument();
		expect(composer()).toHaveValue('something new');
		// The sheet open now is another one, and stays open.
		expect(screen.getByRole('dialog', { name: 'Start a task' })).toBeInTheDocument();
		fireEvent.keyDown(document, { key: 'Escape' });
		fireEvent.click(within(shown).getByRole('button', { name: 'Use it' }));
		expect(composer()).toHaveValue('and the docs\nplease');
		expect(composer()).toHaveFocus();
		expect(notice()).not.toBeInTheDocument();
	});

	it('shows a message too long to come back by its shortened label, and can be dismissed', async () => {
		const b = attached();
		const sheet = await opened(b, [{ index: 2, label: 'a long paste…' }]);
		fireEvent.click(row(sheet, 'a long paste…'));
		fireEvent.click(within(sheet).getByRole('button', { name: 'Rewind' }));
		fireEvent.keyDown(document, { key: 'Escape' });
		fireEvent.change(composer(), { target: { value: 'something new' } });
		act(() => {
			b.say({ type: 'ack', ref: 'r3' });
		});
		const shown = await screen.findByRole('region', { name: /You went back to this message/ });
		expect(within(shown).getByText('a long paste…')).toBeInTheDocument();
		expect(within(shown).getByText('(shortened)')).toBeInTheDocument();
		expect(within(shown).queryByRole('button', { name: 'Use it' })).not.toBeInTheDocument();
		fireEvent.click(within(shown).getByRole('button', { name: 'Dismiss' }));
		expect(notice()).not.toBeInTheDocument();
		expect(composer()).toHaveValue('something new');
	});

	it('shows the shortened label in the sheet when a long message is kept out of the draft', async () => {
		const b = attached();
		const sheet = await opened(b, [{ index: 2, label: 'a long paste…' }]);
		fireEvent.click(row(sheet, 'a long paste…'));
		fireEvent.click(within(sheet).getByRole('button', { name: 'Rewind' }));
		fireEvent.change(composer(), { target: { value: 'typed meanwhile' } });
		act(() => {
			b.say({ type: 'ack', ref: 'r3' });
		});
		await within(sheet).findByText(/Your draft changed in the meantime/);
		expect(
			within(sheet).getByText('a long paste…', { selector: 'blockquote' })
		).toBeInTheDocument();
		expect(within(sheet).getByText('(shortened)')).toBeInTheDocument();
		expect(notice()).not.toBeInTheDocument();
	});

	it('reads a list that failed while offline again when the link comes back', async () => {
		const b = attached();
		fireEvent.click(chip(/^Rewind/));
		const sheet = screen.getByRole('dialog', { name: 'Rewind' });
		act(() => {
			b.last().handlers.close();
		});
		expect(await within(sheet).findByRole('alert')).toHaveTextContent(/dropped/);
		act(() => {
			b.advance(500);
			b.say(hello);
		});
		// Attach picks up the same epoch; the list is asked for again after it.
		await waitFor(() => {
			expect(b.sent().at(-1)).toMatchObject({ type: 'rewind.list' });
		});
		expect(b.sent()[0]).toMatchObject({ type: 'session.attach', epoch: 'e1' });
		const asked = b.sent().at(-1) as Readonly<{ ref: string }>;
		act(() => {
			b.say({ type: 'rewind.points', ref: asked.ref, points });
		});
		expect(
			await within(sheet).findByRole('list', { name: 'Messages, newest first' })
		).toBeInTheDocument();
		expect(within(sheet).queryByRole('alert')).not.toBeInTheDocument();
	});

	it('keeps a draft written while the rewind ran, and shows the message instead', async () => {
		const b = attached();
		const sheet = await opened(b);
		fireEvent.click(row(sheet, 'and the docs'));
		fireEvent.click(within(sheet).getByRole('button', { name: 'Rewind' }));
		fireEvent.change(composer(), { target: { value: 'typed meanwhile' } });
		act(() => {
			b.say({ type: 'ack', ref: 'r3' });
		});
		const note = await within(sheet).findByText(/Your draft changed in the meantime/);
		expect(note).toHaveFocus();
		expect(within(sheet).getByText(/and the docs\s+please/)).toBeInTheDocument();
		expect(composer()).toHaveValue('typed meanwhile');
		expect(screen.getByRole('dialog', { name: 'Rewind' })).toBe(sheet);
	});
});
