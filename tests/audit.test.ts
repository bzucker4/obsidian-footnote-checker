import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditFootnotes, unusedLabels } from '../src/audit';
import { parseFootnotes } from '../src/parse';

const all = { flagUnused: true, flagEmpty: true };

test('sorts each label into missing, unused, duplicate or empty, in note order', () => {
	const text = 'A[^1] B[^2] C[^3] D[^4]\n\n[^1]: Fine.\n[^3]: One.\n[^3]: Two.\n[^4]:\n[^5]: Nobody points here.';
	const problems = auditFootnotes(parseFootnotes(text), all);
	assert.deepEqual(
		problems.map((problem) => [problem.kind, problem.label, problem.refs.length, problem.defs.length]),
		[
			['missing', '2', 1, 0],
			['duplicate', '3', 1, 2],
			['empty', '4', 1, 1],
			['unused', '5', 0, 1],
		],
	);
});

test('can leave out unused and empty footnotes', () => {
	const text = 'A[^1] B[^2]\n\n[^1]:\n[^3]: Spare.\n[^4]: X\n[^4]: Y';
	const problems = auditFootnotes(parseFootnotes(text), { flagUnused: false, flagEmpty: false });
	assert.deepEqual(
		problems.map((problem) => problem.kind),
		['missing', 'duplicate'],
	);
});

test('lists the footnotes no marker points to, for a marker to use instead', () => {
	const notes = parseFootnotes('A[^1] B[^2]\n\n[^1]: One.\n[^3]: Three.\n[^4]: X\n[^4]: Y');
	assert.deepEqual(unusedLabels(notes), ['3']);
});
