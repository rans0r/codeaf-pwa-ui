import { describe, expect, it } from 'vitest';

import { classifyDiff, looksLikeDiff } from './diff';

const kinds = (text: string) => classifyDiff(text).map((line) => line.kind);

const gitDiff = [
	'diff --git a/src/a.ts b/src/a.ts',
	'index 1234567..89abcde 100644',
	'--- a/src/a.ts',
	'+++ b/src/a.ts',
	'@@ -1,3 +1,3 @@',
	' const a = 1;',
	'-const b = 2;',
	'+const b = 3;',
	' const c = 4;',
	'\\ No newline at end of file',
	'',
].join('\n');

describe('looksLikeDiff', () => {
	it('knows a git diff, a bare hunk and a pair of file headers', () => {
		expect(looksLikeDiff(gitDiff)).toBe(true);
		expect(looksLikeDiff('@@ -3 +3 @@\n-a\n+b')).toBe(true);
		expect(looksLikeDiff('--- old.txt\n+++ new.txt\n-a\n+b')).toBe(true);
	});

	it('leaves ordinary output alone', () => {
		expect(looksLikeDiff('ok  \tgithub.com/x/y\t0.01s')).toBe(false);
		expect(looksLikeDiff('- a list item\n+ not a diff')).toBe(false);
		expect(looksLikeDiff('---\ntitle: front matter\n---')).toBe(false);
		expect(looksLikeDiff('--- only one header')).toBe(false);
		expect(looksLikeDiff('')).toBe(false);
	});
});

describe('classifyDiff', () => {
	it('classifies a git diff', () => {
		expect(kinds(gitDiff)).toEqual([
			'file',
			'meta',
			'file',
			'file',
			'hunk',
			'context',
			'removed',
			'added',
			'context',
			'meta',
		]);
		expect(classifyDiff(gitDiff)[6]).toEqual({ kind: 'removed', text: '-const b = 2;' });
	});

	it('counts off a hunk, so removed and added lines that look like headers stay lines', () => {
		expect(kinds('@@ -1,2 +1,2 @@\n--- SQL comment\n+++ counter\n x\n-y\n+z')).toEqual([
			'hunk',
			'removed',
			'added',
			'context',
			'removed',
			'added',
		]);
	});

	it('takes a hunk with no lengths as one line each side, then reads loosely', () => {
		expect(kinds('@@ -3 +3 @@\n-a\n+b\n-c')).toEqual(['hunk', 'removed', 'added', 'removed']);
	});

	it('reads lines loosely once a hunk ends early or outside any hunk', () => {
		expect(kinds('@@ -1,5 +1,5 @@\n-a\nPASS tests\n+b')).toEqual([
			'hunk',
			'removed',
			'context',
			'added',
		]);
		expect(kinds('- old\n+ new\n  same\n@@ loose @@')).toEqual([
			'removed',
			'added',
			'context',
			'hunk',
		]);
	});

	it('reads the next file after a hunk', () => {
		const two = `${gitDiff}diff --git a/b b/b\nnew file mode 100644\n--- /dev/null\n+++ b/b\n@@ -0,0 +1 @@\n+hi`;
		expect(kinds(two).slice(10)).toEqual(['file', 'meta', 'file', 'file', 'hunk', 'added']);
	});

	it('keeps empty context lines and Windows line ends', () => {
		expect(classifyDiff('@@ -1,2 +1,2 @@\r\n\r\n-a\r\n+b\r\n')).toEqual([
			{ kind: 'hunk', text: '@@ -1,2 +1,2 @@' },
			{ kind: 'context', text: '' },
			{ kind: 'removed', text: '-a' },
			{ kind: 'added', text: '+b' },
		]);
	});
});
