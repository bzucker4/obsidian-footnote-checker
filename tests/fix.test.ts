import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDefinition, deleteDefinition, fillDefinition, mergeDefinitions, removeMarkers, retarget } from '../src/fix';
import { parseFootnotes } from '../src/parse';

test('adds a missing footnote after the last one, or at the end of the note', () => {
	const withDefs = 'A[^1] B[^2]\n\n[^1]: One.\n\nAfter.\n';
	assert.equal(addDefinition(withDefs, parseFootnotes(withDefs), '2', '  Two,\n on one line. '), 'A[^1] B[^2]\n\n[^1]: One.\n[^2]: Two, on one line.\n\nAfter.\n');
	const noDefs = 'A[^x]';
	assert.equal(addDefinition(noDefs, parseFootnotes(noDefs), 'x', 'Ex.'), 'A[^x]\n\n[^x]: Ex.\n');
	const endsWithBreak = 'A[^x]\n';
	assert.equal(addDefinition(endsWithBreak, parseFootnotes(endsWithBreak), 'x', 'Ex.'), 'A[^x]\n\n[^x]: Ex.\n');
});

test('points markers at another label', () => {
	const text = 'A[^2] and again[^2].\n\n[^3]: Three.';
	assert.equal(retarget(text, parseFootnotes(text), '2', '3'), 'A[^3] and again[^3].\n\n[^3]: Three.');
});

test('removes markers and the space before them when they end a word', () => {
	const text = 'Claim [^x]. Middle [^x] word and end[^x]';
	assert.equal(removeMarkers(text, parseFootnotes(text), 'x'), 'Claim. Middle [^x] word and end'.replace(' [^x] ', ' '));
});

test('deletes a definition with its indented lines and leaves one blank line', () => {
	const text = 'A[^1]\n\n[^1]: One.\n\n[^9]: Spare\n    more spare\n\nAfter.';
	const spare = parseFootnotes(text).defs[1];
	assert.ok(spare);
	assert.equal(deleteDefinition(text, spare), 'A[^1]\n\n[^1]: One.\n\nAfter.');
	const last = 'A\n\n[^9]: Spare';
	const def = parseFootnotes(last).defs[0];
	assert.ok(def);
	assert.equal(deleteDefinition(last, def), 'A\n');
});

test('fills an empty definition', () => {
	const text = 'A[^1]\n\n[^1]:\nAfter';
	const def = parseFootnotes(text).defs[0];
	assert.ok(def);
	assert.equal(fillDefinition(text, def, 'Now with text.'), 'A[^1]\n\n[^1]: Now with text.\nAfter');
});

test('merges definitions that share a label, keeping text that differs', () => {
	const text = 'A[^1]\n\n[^1]: One.\n[^2]: Two.\n[^1]: one.\n\n[^1]: Another\n    thought.';
	const defs = parseFootnotes(text).defs.filter((def) => def.key === '1');
	assert.equal(mergeDefinitions(text, defs), 'A[^1]\n\n[^1]: One.\n\n    Another\n    thought.\n[^2]: Two.\n');
	const copies = 'A[^1]\n\n[^1]: Same.\n[^1]: Same.';
	assert.equal(mergeDefinitions(copies, parseFootnotes(copies).defs), 'A[^1]\n\n[^1]: Same.');
});

test('a merged empty definition takes the text of a later one', () => {
	const text = '[^1]:\n[^1]: Later text.\nA[^1]';
	assert.equal(mergeDefinitions(text, parseFootnotes(text).defs), '[^1]: Later text.\nA[^1]');
});


test('keeps Windows line breaks when filling and deleting', () => {
	const text = 'A[^1]\r\n\r\n[^1]:\r\n[^2]: Spare\r\n';
	const [empty, spare] = parseFootnotes(text).defs;
	assert.ok(empty && spare);
	assert.equal(fillDefinition(text, empty, 'One.'), 'A[^1]\r\n\r\n[^1]: One.\r\n[^2]: Spare\r\n');
	assert.equal(deleteDefinition(text, spare), 'A[^1]\r\n\r\n[^1]:\r\n');
	assert.equal(spare.text, 'Spare');
});
