import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFix, collectFindings, ScanOptions } from '../src/scan';
import { fakeVault } from './setup/fake-vault';

const options: ScanOptions = { flagUnused: true, flagEmpty: true, ignored: new Set() };

test('lists problems note by note, with the marker in its sentence and spare footnotes to use instead', async () => {
	const { app, notes } = fakeVault({
		'b.md': 'Fine[^1].\n\n[^1]: One.',
		'a.md': 'The claim, see this[^2] for more.\n\n[^1]: Spare footnote\n    with two lines.\n[^3]:\n',
	});
	const findings = await collectFindings(app, notes, options);
	assert.deepEqual(
		findings.map((finding) => [finding.path, finding.kind, finding.label, finding.line]),
		[
			['a.md', 'missing', '2', 1],
			['a.md', 'unused', '1', 3],
			['a.md', 'unused', '3', 5],
		],
	);
	assert.deepEqual(findings[0]?.context, { before: 'The claim, see this', shown: '[^2]', after: ' for more.' });
	assert.deepEqual(findings[0]?.alternatives, [
		{ label: '1', text: 'Spare footnote with two lines.' },
		{ label: '3', text: '' },
	]);
});

test('leaves out footnotes marked as fine', async () => {
	const { app, notes } = fakeVault({ 'a.md': 'A[^1] B[^2]' });
	const [first] = await collectFindings(app, notes, options);
	assert.ok(first);
	const rest = await collectFindings(app, notes, { ...options, ignored: new Set([first.id]) });
	assert.deepEqual(
		rest.map((finding) => finding.label),
		['2'],
	);
});

test('saves fixes, and saves nothing when the footnote changed since the check', async () => {
	const { app, contents, notes } = fakeVault({
		'a.md': 'A[^2]\n\n[^3]: Meant for A.',
		'b.md': 'B[^x]',
		'c.md': 'C\n\n[^old]: Spare.',
	});
	const findings = await collectFindings(app, notes, options);
	const find = (path: string, kind: string) => findings.find((finding) => finding.path === path && finding.kind === kind);
	const a = find('a.md', 'missing');
	const b = find('b.md', 'missing');
	const c = find('c.md', 'unused');
	assert.ok(a && b && c);

	assert.equal(await applyFix(app, a, { type: 'retarget', toLabel: '3' }), 'fixed');
	assert.equal(contents['a.md'], 'A[^3]\n\n[^3]: Meant for A.');

	assert.equal(await applyFix(app, b, { type: 'add', body: 'Source.' }), 'fixed');
	assert.equal(contents['b.md'], 'B[^x]\n\n[^x]: Source.\n');

	contents['c.md'] = 'C\n\n[^old]: Spare, but edited.';
	assert.equal(await applyFix(app, c, { type: 'delete' }), 'changed');
	assert.equal(contents['c.md'], 'C\n\n[^old]: Spare, but edited.');

	assert.equal((await collectFindings(app, notes, options)).filter((finding) => finding.path !== 'c.md').length, 0);
});

test('will not point a marker at a footnote that is already in use', async () => {
	const { app, contents, notes } = fakeVault({ 'a.md': 'A[^2] B[^3]\n\n[^3]: Used by B.' });
	const [missing] = await collectFindings(app, notes, options);
	assert.ok(missing);
	assert.equal(await applyFix(app, missing, { type: 'retarget', toLabel: '3' }), 'changed');
	assert.equal(contents['a.md'], 'A[^2] B[^3]\n\n[^3]: Used by B.');
});

test('merges duplicates and fills empty footnotes through the vault', async () => {
	const { app, contents, notes } = fakeVault({ 'a.md': 'A[^1] B[^2]\n\n[^1]: First.\n[^1]: Second.\n[^2]:' });
	const findings = await collectFindings(app, notes, options);
	const duplicate = findings.find((finding) => finding.kind === 'duplicate');
	const empty = findings.find((finding) => finding.kind === 'empty');
	assert.ok(duplicate && empty);
	assert.equal(await applyFix(app, duplicate, { type: 'merge' }), 'fixed');
	assert.equal(await applyFix(app, empty, { type: 'fill', body: 'Two.' }), 'fixed');
	assert.equal(contents['a.md'], 'A[^1] B[^2]\n\n[^1]: First.\n\n    Second.\n[^2]: Two.');
});
