import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { Settings, Snapshot } from '@/lib/protocol';
import { bench, hello } from '@/tests/bench';

import { App } from './App';

const settings: Settings = { model: 'model-a', effort: 'medium', effort_supported: true };

const attached = (change: Partial<Snapshot> = {}) => {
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
				history: [{ role: 'user', text: 'fix the test' }],
				questions: [],
				tasks: [],
				running: false,
				driving: true,
				settings,
				...change,
			},
		});
	});
	return b;
};

const chip = (name: RegExp) =>
	within(screen.getByRole('group', { name: 'Quick actions' })).getByRole('button', { name });

describe('quick-action chips', () => {
	it('are disabled until attached, then show the model and effort', () => {
		const b = bench();
		render(<App session={b.session} />);
		expect(chip(/^Effort/)).toBeDisabled();
		act(() => {
			b.say(hello);
			b.say({
				type: 'state.snapshot',
				ref: 'r1',
				repo: '/w/beta',
				snapshot: {
					seq: 1,
					history: [],
					questions: [],
					tasks: [],
					running: false,
					driving: true,
					settings,
				},
			});
		});
		expect(chip(/^Effort medium$/)).toBeEnabled();
		expect(chip(/^Model model-a$/)).toBeEnabled();
		act(() => {
			b.say({
				type: 'event',
				event: { seq: 2, kind: 'settings', settings: { effort_supported: false } },
			});
		});
		expect(chip(/^Effort n\/a$/)).toBeInTheDocument();
		expect(chip(/^Model$/)).toBeInTheDocument();
	});

	it('sets the effort, shows a refusal, and gives focus back to the chip', async () => {
		const b = attached();
		const opener = chip(/^Effort/);
		fireEvent.click(opener);
		const sheet = screen.getByRole('dialog', { name: 'Effort' });
		expect(sheet).toHaveAttribute('aria-modal', 'true');
		expect(sheet).toHaveFocus();
		expect(within(sheet).getByRole('button', { name: 'medium' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		fireEvent.click(within(sheet).getByRole('button', { name: 'max' }));
		expect(b.sent().at(-1)).toEqual({ type: 'settings.effort', effort: 'max', ref: 'r2' });
		expect(within(sheet).getByRole('status')).toHaveTextContent('Waiting');
		act(() => {
			b.say({ type: 'error', ref: 'r2', code: 'unsupported', message: 'no effort dial' });
		});
		expect(await within(sheet).findByRole('alert')).toHaveTextContent('no effort dial');
		fireEvent.click(within(sheet).getByRole('button', { name: 'high' }));
		act(() => {
			b.say({ type: 'ack', ref: 'r3' });
		});
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		});
		// Focus comes back as the sheet's effects are cleaned up, which can land just after it is gone.
		await waitFor(() => {
			expect(opener).toHaveFocus();
		});
	});

	it('leaves the sheet open now alone when an earlier one is answered', async () => {
		const b = attached();
		fireEvent.click(chip(/^Effort/));
		const effort = screen.getByRole('dialog', { name: 'Effort' });
		const rungs = within(effort).getByRole('group', { name: 'Effort' });
		fireEvent.click(within(rungs).getByRole('button', { name: 'max' }));
		fireEvent.keyDown(document, { key: 'Escape' });
		fireEvent.click(chip(/^Task/));
		const task = screen.getByRole('dialog', { name: 'Start a task' });
		fireEvent.change(within(task).getByLabelText('Brief'), { target: { value: 'tidy up' } });
		act(() => {
			b.say({ type: 'ack', ref: 'r2' });
		});
		await act(async () => {
			await Promise.resolve();
		});
		expect(screen.getByRole('dialog', { name: 'Start a task' })).toBe(task);
		expect(within(task).getByLabelText('Brief')).toHaveValue('tidy up');
	});

	it('explains an engine with no effort setting', () => {
		attached({ settings: { model: 'model-a', effort_supported: false } });
		fireEvent.click(chip(/^Effort/));
		const sheet = screen.getByRole('dialog', { name: 'Effort' });
		expect(within(sheet).getByText(/no effort setting/)).toBeInTheDocument();
		expect(within(sheet).getByRole('button', { name: 'auto' })).toBeDisabled();
	});

	it('closes on Escape, the close button or the backdrop, and keeps Tab inside', () => {
		attached();
		const opener = chip(/^Model/);
		fireEvent.click(opener);
		const sheet = screen.getByRole('dialog', { name: 'Model' });
		const close = within(sheet).getByRole('button', { name: 'Close' });
		fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
		expect(within(sheet).getByRole('button', { name: 'Set' })).toHaveFocus();
		fireEvent.keyDown(document, { key: 'Tab' });
		expect(close).toHaveFocus();
		// Inside the sheet, Tab is the browser's to move.
		expect(fireEvent.keyDown(document, { key: 'Tab' })).toBe(true);
		screen.getByLabelText('Message').focus();
		fireEvent.keyDown(document, { key: 'Tab' });
		expect(close).toHaveFocus();
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		expect(opener).toHaveFocus();
		fireEvent.click(opener);
		fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		fireEvent.click(opener);
		fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
	});

	it('sets the model from a field filled with the current one', async () => {
		const b = attached();
		fireEvent.click(chip(/^Model/));
		const sheet = screen.getByRole('dialog', { name: 'Model' });
		const field = within(sheet).getByLabelText('Model');
		expect(field).toHaveValue('model-a');
		fireEvent.change(field, { target: { value: '  ' } });
		expect(within(sheet).getByRole('button', { name: 'Set' })).toBeDisabled();
		fireEvent.change(field, { target: { value: ' model-b ' } });
		fireEvent.click(within(sheet).getByRole('button', { name: 'Set' }));
		expect(b.sent().at(-1)).toEqual({ type: 'settings.model', model: 'model-b', ref: 'r2' });
		act(() => {
			b.say({ type: 'ack', ref: 'r2' });
		});
		await waitFor(() => {
			expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		});
	});

	it('starts a task from a brief, and says why one was refused', async () => {
		const b = attached();
		fireEvent.click(chip(/^Task/));
		const sheet = screen.getByRole('dialog', { name: 'Start a task' });
		expect(within(sheet).getByText(/“solo”/)).toBeInTheDocument();
		fireEvent.change(within(sheet).getByLabelText('Brief'), {
			target: { value: 'solo tidy the docs' },
		});
		fireEvent.click(within(sheet).getByRole('button', { name: 'Start' }));
		expect(b.sent().at(-1)).toEqual({
			type: 'task.start',
			brief: 'solo tidy the docs',
			ref: 'r2',
		});
		act(() => {
			b.say({ type: 'error', ref: 'r2', code: 'failed', message: 'no workers' });
		});
		expect(await within(sheet).findByRole('alert')).toHaveTextContent('no workers');
		expect(within(sheet).getByLabelText('Brief')).toHaveValue('solo tidy the docs');
	});
});

describe('slash commands', () => {
	const type = (text: string) => {
		fireEvent.change(screen.getByLabelText('Message'), { target: { value: text } });
	};
	const drawer = () => screen.queryByRole('list', { name: 'Commands' });

	it('lists the commands that match what is typed, and opens the one picked', () => {
		attached();
		type('/');
		expect(within(drawer() as HTMLElement).getAllByRole('button')).toHaveLength(5);
		type('/RE');
		const rows = within(drawer() as HTMLElement).getAllByRole('button');
		expect(rows.map((row) => row.textContent)).toEqual([
			'/rewindGo back to an earlier message',
		]);
		type('/effort high');
		expect(drawer()).not.toBeInTheDocument();
		type('/m');
		fireEvent.click(within(drawer() as HTMLElement).getByRole('button', { name: /\/model/ }));
		expect(screen.getByRole('dialog', { name: 'Model' })).toBeInTheDocument();
		expect(screen.getByLabelText('Message', { selector: 'textarea' })).toHaveValue('');
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(screen.getByLabelText('Message', { selector: 'textarea' })).toHaveFocus();
	});

	it('stays a plain text box and says in a live region when the list opens', () => {
		attached();
		const box = screen.getByRole('textbox', { name: 'Message' });
		expect(box).not.toHaveAttribute('role');
		expect(box).not.toHaveAttribute('aria-expanded');
		expect(box).not.toHaveAttribute('aria-autocomplete');
		const hint = document.getElementById('slash-hint') as HTMLElement;
		expect(hint).toHaveAttribute('role', 'status');
		expect(box).toHaveAccessibleDescription('');
		expect(hint).toHaveTextContent(/^$/);
		type('/');
		expect(hint).toHaveTextContent('5 commands. Press Down to choose.');
		expect(box).toHaveAccessibleDescription('5 commands. Press Down to choose.');
		type('/RE');
		expect(hint).toHaveTextContent('1 command. Press Down to choose.');
		type('/effort high');
		expect(hint).toHaveTextContent(/^$/);
		type('/');
		fireEvent.keyDown(box, { key: 'Escape' });
		expect(hint).toHaveTextContent(/^$/);
		// The list still has a name and is made of buttons.
		type('/m');
		expect(within(drawer() as HTMLElement).getAllByRole('button')).toHaveLength(1);
	});

	it('opens the list again when the same text is typed after Escape', () => {
		attached();
		const box = screen.getByLabelText('Message');
		type('/');
		fireEvent.keyDown(box, { key: 'Escape' });
		expect(drawer()).not.toBeInTheDocument();
		type('');
		type('/');
		expect(drawer()).toBeInTheDocument();
	});

	it('moves through the list with the arrow keys and closes it with Escape', () => {
		attached();
		const box = screen.getByLabelText('Message');
		const hint = document.getElementById('slash-hint') as HTMLElement;
		type('/');
		expect(hint).toHaveTextContent('5 commands');
		expect(box).toHaveAttribute('aria-controls', 'slash-commands');
		fireEvent.keyDown(box, { key: 'ArrowDown' });
		const rows = within(drawer() as HTMLElement).getAllByRole('button');
		expect(rows[0]).toHaveFocus();
		fireEvent.keyDown(rows[0] as HTMLElement, { key: 'ArrowDown' });
		expect(rows[1]).toHaveFocus();
		fireEvent.keyDown(rows[1] as HTMLElement, { key: 'ArrowUp' });
		expect(rows[0]).toHaveFocus();
		fireEvent.keyDown(rows[0] as HTMLElement, { key: 'ArrowUp' });
		expect(box).toHaveFocus();
		(rows[4] as HTMLElement).focus();
		fireEvent.keyDown(rows[4] as HTMLElement, { key: 'ArrowDown' });
		expect(box).toHaveFocus();
		fireEvent.keyDown(box, { key: 'ArrowDown' });
		fireEvent.keyDown(rows[0] as HTMLElement, { key: 'a' });
		expect(rows[0]).toHaveFocus();
		fireEvent.keyDown(rows[0] as HTMLElement, { key: 'Escape' });
		expect(box).toHaveFocus();
		expect(drawer()).not.toBeInTheDocument();
		expect(hint).toHaveTextContent(/^$/);
		// It stays closed until the draft changes.
		fireEvent.keyDown(box, { key: 'ArrowDown' });
		expect(box).toHaveFocus();
		type('/e');
		expect(drawer()).toBeInTheDocument();
		fireEvent.keyDown(box, { key: 'Escape' });
		expect(drawer()).not.toBeInTheDocument();
		type('/');
		expect(drawer()).toBeInTheDocument();
	});

	it('suggests and runs a command typed after spaces alike', async () => {
		const b = attached();
		type('  /ef');
		expect(within(drawer() as HTMLElement).getAllByRole('button')).toHaveLength(1);
		type('  /effort high');
		fireEvent.click(screen.getByRole('button', { name: 'Send' }));
		expect(b.sent().at(-1)).toEqual({ type: 'settings.effort', effort: 'high', ref: 'r2' });
		act(() => {
			b.say({ type: 'ack', ref: 'r2' });
		});
		await waitFor(() => {
			expect(screen.getByLabelText('Message')).toHaveValue('');
		});
	});

	it('sends words after /stop or /rewind as a message', async () => {
		const b = attached();
		const send = async (text: string, ref: string) => {
			type(text);
			fireEvent.click(screen.getByRole('button', { name: 'Send' }));
			expect(b.sent().at(-1)).toEqual({ type: 'turn.submit', text, mode: 'send', ref });
			act(() => {
				b.say({ type: 'ack', ref });
			});
			await waitFor(() => {
				expect(screen.getByLabelText('Message')).toHaveValue('');
			});
		};
		await send('/stop using tabs', 'r2');
		await send('/rewind the tape', 'r3');
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
	});

	it('refuses an effort or model over more than one line and keeps the draft', () => {
		const b = attached();
		type('/model model-b\nand more');
		fireEvent.click(screen.getByRole('button', { name: 'Send' }));
		expect(screen.getByRole('alert')).toHaveTextContent('/model takes one line only.');
		type('/effort high\nlow');
		fireEvent.click(screen.getByRole('button', { name: 'Send' }));
		expect(screen.getByRole('alert')).toHaveTextContent('/effort takes one line only.');
		expect(screen.getByLabelText('Message')).toHaveValue('/effort high\nlow');
		expect(b.sent()).toHaveLength(1);
	});

	it('runs a command with an argument instead of sending it, then clears the draft', async () => {
		const b = attached();
		const box = screen.getByLabelText('Message');
		const send = async (text: string, ref: string) => {
			type(text);
			fireEvent.click(screen.getByRole('button', { name: 'Send' }));
			act(() => {
				b.say({ type: 'ack', ref });
			});
			await waitFor(() => {
				expect(box).toHaveValue('');
			});
		};
		await send('/effort High', 'r2');
		await send('/model  model-b ', 'r3');
		await send('/task fix the flaky test', 'r4');
		expect(b.sent().slice(1)).toEqual([
			{ type: 'settings.effort', effort: 'high', ref: 'r2' },
			{ type: 'settings.model', model: 'model-b', ref: 'r3' },
			{ type: 'task.start', brief: 'fix the flaky test', ref: 'r4' },
		]);
		await send('/stop', 'r5');
		expect(b.sent().at(-1)).toEqual({ type: 'turn.cancel', ref: 'r5' });
		await send('/fix the build', 'r6');
		expect(b.sent().at(-1)).toEqual({
			type: 'turn.submit',
			text: '/fix the build',
			mode: 'send',
			ref: 'r6',
		});
	});

	it('keeps the command and says why when it is refused', async () => {
		const b = attached();
		type('/effort max');
		fireEvent.click(screen.getByRole('button', { name: 'Send' }));
		act(() => {
			b.say({ type: 'error', ref: 'r2', code: 'unsupported', message: 'no effort dial' });
		});
		expect(await screen.findByText('no effort dial')).toBeInTheDocument();
		expect(screen.getByLabelText('Message')).toHaveValue('/effort max');
	});

	it('opens a sheet for a bare command, and stops from the list', () => {
		const b = attached();
		type('/rewind');
		fireEvent.click(screen.getByRole('button', { name: 'Send' }));
		expect(screen.getByRole('dialog', { name: 'Rewind' })).toBeInTheDocument();
		expect(b.sent().at(-1)).toMatchObject({ type: 'rewind.list' });
		fireEvent.keyDown(document, { key: 'Escape' });
		type('/task');
		fireEvent.keyDown(screen.getByLabelText('Message'), { key: 'Enter', ctrlKey: true });
		expect(screen.getByRole('dialog', { name: 'Start a task' })).toBeInTheDocument();
		fireEvent.keyDown(document, { key: 'Escape' });
		type('/st');
		fireEvent.click(within(drawer() as HTMLElement).getByRole('button', { name: /\/stop/ }));
		expect(b.sent().at(-1)).toMatchObject({ type: 'turn.cancel' });
		expect(screen.getByLabelText('Message')).toHaveValue('');
	});
});

describe('approval cards', () => {
	const consent = (options: readonly { key: string; label: string }[] | null) => ({
		id: 5,
		kind: 'consent',
		head: 'Run rm -rf build?',
		reason: 'It deletes the build folder.',
		options,
	});

	it('answers a consent question by name', async () => {
		const b = attached();
		act(() => {
			b.say({
				type: 'event',
				event: {
					seq: 2,
					kind: 'question',
					question: consent([
						{ key: '1', label: 'allow once' },
						{ key: '2', label: 'always' },
						{ key: '3', label: 'deny' },
					]),
				},
			});
		});
		const card = screen.getByRole('article', { name: 'Run rm -rf build?' });
		expect(within(card).getByText('Approval needed')).toBeInTheDocument();
		expect(
			within(card)
				.getAllByRole('button')
				.map((button) => button.textContent)
		).toEqual(['Allow', 'Deny', 'Always allow']);
		fireEvent.click(within(card).getByRole('button', { name: 'Always allow' }));
		expect(b.sent().at(-1)).toEqual({
			type: 'approval.respond',
			approval_id: 5,
			decision: 'always_allow',
			ref: 'r2',
		});
		act(() => {
			b.say({ type: 'error', ref: 'r2', code: 'failed', message: 'already answered' });
		});
		expect(await within(card).findByRole('alert')).toHaveTextContent('already answered');
		fireEvent.click(within(card).getByRole('button', { name: 'Deny' }));
		expect(b.sent().at(-1)).toMatchObject({ approval_id: 5, decision: 'deny' });
	});

	it('leaves out Always allow when the question does not offer it', () => {
		const b = attached();
		act(() => {
			b.say({
				type: 'event',
				event: {
					seq: 2,
					kind: 'question',
					question: consent([
						{ key: '1', label: 'allow once' },
						{ key: '3', label: 'deny' },
					]),
				},
			});
			b.say({
				type: 'event',
				event: { seq: 3, kind: 'question', question: { ...consent(null), id: 6 } },
			});
		});
		const [narrow, open] = screen.getAllByRole('article');
		expect(within(narrow as HTMLElement).getAllByRole('button')).toHaveLength(2);
		expect(within(open as HTMLElement).getAllByRole('button')).toHaveLength(3);
		fireEvent.click(within(narrow as HTMLElement).getByRole('button', { name: 'Allow' }));
		expect(b.sent().at(-1)).toMatchObject({ approval_id: 5, decision: 'allow' });
	});
});
