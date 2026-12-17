import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { Entry } from '@/lib/protocol';

import { Conversation } from './Conversation';

const show = (history: readonly Entry[]) =>
	render(
		<Conversation
			first={0}
			history={history}
			outbox={[]}
			running={false}
			truncated={false}
			onDismiss={() => undefined}
		/>
	);

describe('Conversation', () => {
	it('renders assistant and reasoning text as markdown', () => {
		const { container } = show([
			{ role: 'reasoning', text: 'Check **the** tests' },
			{ role: 'assistant', text: 'All *green*.' },
		]);
		expect(screen.getByText('green').tagName).toBe('EM');
		fireEvent.click(screen.getByText('Thinking'));
		expect(container.querySelector('details strong')).toHaveTextContent('the');
	});

	it('shows a tool that printed a diff line by line', () => {
		const { container } = show([
			{
				role: 'tool',
				tool: 'bash',
				hint: 'git diff',
				output: 'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n keep\n-old\n+new\n',
			},
		]);
		fireEvent.click(screen.getByText('bash'));
		const lines = [...container.querySelectorAll('[data-kind]')].map((line) => [
			line.getAttribute('data-kind'),
			line.textContent,
		]);
		expect(lines).toEqual([
			['file', 'diff --git a/x b/x'],
			['file', '--- a/x'],
			['file', '+++ b/x'],
			['hunk', '@@ -1,2 +1,2 @@'],
			['context', ' keep'],
			['removed', 'removed -old'],
			['added', 'added +new'],
		]);
	});

	it('colours only the hunk in tool output that quotes one', () => {
		const { container } = show([
			{
				role: 'tool',
				tool: 'bash',
				hint: 'cat notes.md',
				output: '- an item\n@@ -1 +1 @@\n-old\n+new\n- another item',
			},
		]);
		const kinds = [...container.querySelectorAll('[data-kind]')].map((line) =>
			line.getAttribute('data-kind')
		);
		expect(kinds).toEqual(['context', 'hunk', 'removed', 'added', 'context']);
		expect(container.querySelector('[data-kind="removed"] .sr-only')).toHaveClass(
			'select-none'
		);
	});

	it('shows other tool output as plain text, never as markdown', () => {
		const { container } = show([
			{
				role: 'tool',
				tool: 'bash',
				hint: 'go test',
				output: '**not bold**\n- a',
				failed: true,
				exit: 1,
			},
		]);
		expect(screen.getByText('failed (exit 1)')).toBeInTheDocument();
		expect(container.querySelector('[data-kind]')).toBeNull();
		expect(container.querySelector('strong')).toBeNull();
		expect(container.querySelector('pre')?.textContent).toBe('**not bold**\n- a');
	});
});
