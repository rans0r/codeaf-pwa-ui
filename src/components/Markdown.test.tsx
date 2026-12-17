import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Markdown } from './Markdown';

describe('Markdown', () => {
	it('renders emphasis, lists, links and code', () => {
		const { container } = render(
			<Markdown
				text={[
					'Some **bold** and `inline` code.',
					'',
					'- one',
					'- two',
					'',
					'1. first',
					'',
					'See [the docs](https://example.com/docs) or [mail](mailto:a@example.com).',
					'',
					'```ts',
					'const x = 1;',
					'```',
				].join('\n')}
			/>
		);
		expect(screen.getByText('bold').tagName).toBe('STRONG');
		expect(screen.getByText('inline').tagName).toBe('CODE');
		expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
			'one',
			'two',
			'first',
		]);
		const docs = screen.getByRole('link', { name: 'the docs' });
		expect(docs).toHaveAttribute('href', 'https://example.com/docs');
		expect(docs).toHaveAttribute('target', '_blank');
		expect(docs).toHaveAttribute('rel', 'noreferrer noopener');
		expect(screen.getByRole('link', { name: 'mail' })).toHaveAttribute(
			'href',
			'mailto:a@example.com'
		);
		const block = container.querySelector('pre code');
		expect(block).toHaveTextContent('const x = 1;');
		expect(block?.textContent).toBe('const x = 1;');
	});

	it('drops links that are not http(s) or mailto', () => {
		render(
			<Markdown text="[click](javascript:alert(1)) [data](data:text/html,hi) [here](./x.html)" />
		);
		expect(screen.queryByRole('link')).not.toBeInTheDocument();
		expect(screen.getByText('click')).toBeInTheDocument();
		expect(screen.getByText('data')).toBeInTheDocument();
	});

	it('drops links that only disguise a script address', () => {
		const { container } = render(
			<Markdown
				text={[
					'[a]( JavaScript:alert(1))',
					'[b](<java\tscript:x>)',
					'[c](&#106;avascript:x)',
					'[d][r]',
					'',
					'[r]: javascript:x',
				].join('\n\n')}
			/>
		);
		expect(container.querySelector('[href]')).toBeNull();
		expect(screen.queryByRole('link')).not.toBeInTheDocument();
		expect(['a', 'b', 'c', 'd'].map((text) => screen.getByText(text).tagName)).toEqual([
			'SPAN',
			'SPAN',
			'SPAN',
			'SPAN',
		]);
	});

	it('renders a linked image as one link, never a link in a link', () => {
		const { container } = render(
			<Markdown
				text={
					'[![CI](https://x.example/b.svg)](https://ci.example) [![](https://x.example/c.svg) build](https://ci.example/2)'
				}
			/>
		);
		expect(container.querySelector('a a')).toBeNull();
		expect(container.querySelector('img')).toBeNull();
		expect(screen.getAllByRole('link')).toHaveLength(2);
		expect(screen.getByRole('link', { name: 'CI' })).toHaveAttribute(
			'href',
			'https://ci.example'
		);
		expect(screen.getByRole('link', { name: 'image build' })).toHaveAttribute(
			'href',
			'https://ci.example/2'
		);
	});

	it('shows raw HTML as text', () => {
		const { container } = render(<Markdown text={'<b>hi</b> <script>alert(1)</script>'} />);
		expect(container.querySelector('b')).toBeNull();
		expect(container.querySelector('script')).toBeNull();
	});

	it('never loads an image, linking to it by its alt text', () => {
		const { container } = render(
			<Markdown text="![a cat](https://example.com/cat.png) ![](javascript:x)" />
		);
		expect(container.querySelector('img')).toBeNull();
		expect(screen.getByRole('link', { name: 'a cat' })).toHaveAttribute(
			'href',
			'https://example.com/cat.png'
		);
		expect(screen.getByText('image')).toBeInTheDocument();
		expect(screen.getAllByRole('link')).toHaveLength(1);
	});

	it('renders a fence that is still streaming, then closes it', () => {
		const { container, rerender } = render(<Markdown text={'Here:\n\n```py\nprint(1)\npri'} />);
		expect(container.querySelector('pre code')).toHaveTextContent('print(1) pri');
		rerender(<Markdown text={'Here:\n\n```py\nprint(1)\nprint(2)\n```\n\nDone.'} />);
		expect(container.querySelector('pre code')?.textContent).toBe('print(1)\nprint(2)');
		expect(screen.getByText('Done.')).toBeInTheDocument();
		rerender(<Markdown text={'```'} />);
		expect(container.querySelector('pre code')?.textContent).toBe('');
	});

	it('renders a table that is still streaming', () => {
		const { container, rerender } = render(<Markdown text={'| a | b |\n|:-'} />);
		expect(container).toHaveTextContent('| a | b |');
		rerender(<Markdown text={'| a | b |\n|:--|--:|\n| 1 |'} />);
		expect(screen.getByRole('columnheader', { name: 'a' })).toBeInTheDocument();
		expect(screen.getByRole('cell', { name: '1' })).toBeInTheDocument();
		rerender(<Markdown text={'| a | b |\n|:--|--:|\n| 1 | 2 | 3'} />);
		expect(screen.getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['1', '2']);
	});

	it('renders a diff fence line by line', () => {
		const { container } = render(
			<Markdown text={'```diff\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-old\n+new\n```'} />
		);
		expect(container.querySelector('[data-kind="removed"]')).toHaveTextContent('removed -old');
		expect(container.querySelector('[data-kind="added"]')).toHaveTextContent('added +new');
		expect(container.querySelectorAll('[data-kind="file"]')).toHaveLength(2);
		expect(container.querySelector('[data-kind="hunk"]')).toHaveTextContent('@@ -1 +1 @@');
	});

	it('styles headings, quotes, tables and rules', () => {
		const { container } = render(
			<Markdown
				text={[
					'# One',
					'## Two',
					'### Three',
					'#### Four',
					'##### Five',
					'###### Six',
					'',
					'> quoted',
					'',
					'| a | b |',
					'|:--|--:|',
					'| 1 | 2 |',
					'',
					'---',
					'',
					'3. three',
				].join('\n')}
			/>
		);
		const headings = screen.getAllByRole('heading');
		expect(headings.map((heading) => heading.tagName)).toEqual([
			'H3',
			'H3',
			'H4',
			'H5',
			'H6',
			'H6',
		]);
		expect(headings[0]).toHaveClass('text-lg');
		expect(headings[1]).toHaveClass('text-base');
		expect(container.querySelector('h1, h2')).toBeNull();
		expect(container.querySelector('blockquote')).toHaveTextContent('quoted');
		expect(container.querySelector('.overflow-x-auto > table')).not.toBeNull();
		expect(screen.getByRole('columnheader', { name: 'b' })).toHaveStyle({
			textAlign: 'right',
		});
		expect(screen.getByRole('cell', { name: '1' })).toHaveStyle({ textAlign: 'left' });
		expect(container.querySelector('hr')).not.toBeNull();
		expect(container.querySelector('ol')).toHaveAttribute('start', '3');
	});
});
