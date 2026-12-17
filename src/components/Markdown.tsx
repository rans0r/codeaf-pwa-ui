import { memo } from 'react';
import ReactMarkdown, { type Components, type ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { DiffView } from '@/components/DiffView';

type Node = NonNullable<ExtraProps['node']>;
type Child = Node['children'][number];

/** Where a link may lead. Anything else (javascript:, data:, relative paths) is dropped. */
const SAFE_URL = /^(?:https?:\/\/|mailto:)/iu;

const keepSafe = (url: string): string | undefined => (SAFE_URL.test(url) ? url : undefined);

const textOf = (node: Child): string =>
	node.type === 'text'
		? node.value
		: 'children' in node
			? node.children.map(textOf).join('')
			: '';

/** What an image shows as, since it is never loaded: its alt text, or "image". */
const imageLabel = (alt: unknown): string =>
	typeof alt === 'string' && alt !== '' ? alt : 'image';

const hasImage = (node: Child): boolean =>
	node.type === 'element' && (node.tagName === 'img' || node.children.some(hasImage));

/** A link's text, with each image in it as its label. */
const labelOf = (node: Child): string =>
	node.type === 'element' && node.tagName === 'img'
		? imageLabel(node.properties.alt)
		: node.type === 'text'
			? node.value
			: 'children' in node
				? node.children.map(labelOf).join('')
				: '';

const languageOf = (code: Child | undefined): string | undefined => {
	const names = code?.type === 'element' ? code.properties.className : undefined;
	const name = Array.isArray(names)
		? names.map(String).find((each) => each.startsWith('language-'))
		: undefined;
	return name?.slice('language-'.length).toLowerCase();
};

const LINK = 'break-words text-sky-300 underline underline-offset-2';

const CodeBlock = ({ node }: Readonly<ExtraProps>) => {
	const code = node?.children[0];
	const language = languageOf(code);
	// A fence's text ends with the newline before its closing fence.
	const text = code === undefined ? '' : textOf(code).replace(/\n$/u, '');
	return language === 'diff' || language === 'patch' ? (
		<DiffView
			className="rounded-lg border border-slate-800 bg-slate-950 py-2"
			mode="loose"
			text={text}
		/>
	) : (
		<pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-5 text-slate-200">
			<code>{text}</code>
		</pre>
	);
};

/**
 * Each element styled for a narrow dark screen. `pre` renders its code
 * itself, so `code` only ever meets inline code.
 */
const COMPONENTS: Components = {
	p: ({ children }) => <p>{children}</p>,
	// An image in a link would render as a link of its own, so a linked image
	// (a badge) becomes one link whose text is the image's label.
	a: ({ children, href, node }) =>
		href === undefined ? (
			<span>{children}</span>
		) : (
			<a className={LINK} href={href} rel="noreferrer noopener" target="_blank">
				{node?.children.some(hasImage) === true
					? node.children.map(labelOf).join('')
					: children}
			</a>
		),
	// Images are never loaded: the app fetches no address an agent wrote.
	img: ({ alt, src }) => {
		const label = imageLabel(alt);
		return typeof src === 'string' ? (
			<a className={LINK} href={src} rel="noreferrer noopener" target="_blank">
				{label}
			</a>
		) : (
			<span>{label}</span>
		);
	},
	code: ({ children }) => (
		<code className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[0.85em] break-words">
			{children}
		</code>
	),
	pre: CodeBlock,
	ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
	ol: ({ children, start }) => (
		<ol className="list-decimal space-y-1 pl-5" start={start}>
			{children}
		</ol>
	),
	li: ({ children }) => <li className="[&>ol]:mt-1 [&>ul]:mt-1">{children}</li>,
	blockquote: ({ children }) => (
		<blockquote className="space-y-2 border-l-2 border-slate-600 pl-3 text-slate-400">
			{children}
		</blockquote>
	),
	// The app's own title is the page's h1, so markdown headings start at h3,
	// each keeping its own level's look.
	h1: ({ children }) => <h3 className="text-lg font-semibold">{children}</h3>,
	h2: ({ children }) => <h3 className="text-base font-semibold">{children}</h3>,
	h3: ({ children }) => <h4 className="text-sm font-semibold">{children}</h4>,
	h4: ({ children }) => <h5 className="text-sm font-medium text-slate-300">{children}</h5>,
	h5: ({ children }) => <h6 className="text-sm font-medium text-slate-300">{children}</h6>,
	h6: ({ children }) => <h6 className="text-sm font-medium text-slate-300">{children}</h6>,
	table: ({ children }) => (
		<div className="overflow-x-auto">
			<table className="border-collapse text-sm">{children}</table>
		</div>
	),
	th: ({ children, style }) => (
		<th className="border border-slate-700 px-2 py-1 text-left font-semibold" style={style}>
			{children}
		</th>
	),
	td: ({ children, style }) => (
		<td className="border border-slate-700 px-2 py-1" style={style}>
			{children}
		</td>
	),
	hr: () => <hr className="border-slate-700" />,
};

const plugins = [remarkGfm];

/**
 * Markdown from the agent, as React elements: GitHub's flavour, no raw HTML
 * (it shows as text), links only to http(s) and mailto, opened in a new tab,
 * images shown as links (a linked image as one link), and headings
 * from h3 down, under the app's own. Text that is still streaming, such as a fence
 * not yet closed, renders as far as it goes. Memoized on the text, so rows
 * that are done do not render again while a new one streams.
 */
const MarkdownBody = ({ text }: Readonly<{ text: string }>) => (
	<div className="min-w-0 space-y-3 break-words">
		<ReactMarkdown components={COMPONENTS} remarkPlugins={plugins} urlTransform={keepSafe}>
			{text}
		</ReactMarkdown>
	</div>
);

export const Markdown = memo(MarkdownBody);
