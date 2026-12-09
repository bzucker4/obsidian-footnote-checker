import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFootnotes } from '../src/parse';

test('finds markers and one-line definitions, with labels matched without case', () => {
	const text = 'Intro.[^1] More[^Note].\n\n[^1]: First.\n[^note]: Second [^1] inside.';
	const { refs, defs } = parseFootnotes(text);
	assert.deepEqual(
		refs.map((ref) => [ref.label, ref.key, ref.line, text.slice(ref.start, ref.end)]),
		[
			['1', '1', 1, '[^1]'],
			['Note', 'note', 1, '[^Note]'],
			['1', '1', 4, '[^1]'],
		],
	);
	assert.deepEqual(
		defs.map((def) => [def.label, def.line, def.text]),
		[
			['1', 3, 'First.'],
			['note', 4, 'Second [^1] inside.'],
		],
	);
});

test('reads indented lines and blank lines between them as part of a definition', () => {
	const text = 'A[^long]\n\n[^long]: First line\n    second line\n\n    New paragraph.\n\nNot part of it.\n';
	const [def] = parseFootnotes(text).defs;
	assert.ok(def);
	assert.equal(def.text, 'First line\nsecond line\n\nNew paragraph.');
	assert.equal(text.slice(def.start, def.end), '[^long]: First line\n    second line\n\n    New paragraph.');
});

test('skips code, inline code, comments, math, properties, escapes, inline footnotes and wikilinks', () => {
	const text = [
		'---',
		'note: "[^p]"',
		'---',
		'Real[^ok] and `[^code]` and %%[^comment]%% and <!-- [^html] --> and \\[^escaped] and ^[inline note].',
		'$$x[^math]$$ and [[^block]] and [^link](https://a.com) and [^two words]',
		'```',
		'[^fenced]: not a footnote',
		'```',
		'    [^indented]: indented code, not a footnote',
		'[^ok]: Fine.',
	].join('\n');
	const { refs, defs } = parseFootnotes(text);
	assert.deepEqual(
		refs.map((ref) => ref.label),
		['ok'],
	);
	assert.deepEqual(
		defs.map((def) => def.label),
		['ok'],
	);
});

test('reads an empty definition', () => {
	const [def] = parseFootnotes('A[^2]\n\n[^2]:\n').defs;
	assert.equal(def?.text, '');
});
