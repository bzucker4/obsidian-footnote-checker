import { App, Modal, Notice, TFile } from 'obsidian';
import { ProblemKind } from './audit';
import { cleanBody } from './fix';
import { applyFix, collectFindings, Finding, FixAction, FixOutcome } from './scan';
import type FootnoteCheckerPlugin from './main';

const GROUPS: readonly { kind: ProblemKind; title: string; hint: string }[] = [
	{ kind: 'missing', title: 'Markers with no footnote', hint: 'The note has no footnote with this label, so Obsidian shows the marker as plain text, like [^2].' },
	{ kind: 'duplicate', title: 'Labels used for more than one footnote', hint: 'Two or more footnotes share a label, so only one of them is shown.' },
	{ kind: 'unused', title: 'Footnotes nothing points to', hint: 'No marker in the note uses these labels, so their text is never shown in reading view or on Publish.' },
	{ kind: 'empty', title: 'Empty footnotes', hint: 'These footnotes have a label but no text, so the note ends with a blank footnote.' },
];

/** How many footnotes in the same note to offer as the one a marker meant. */
const MAX_ALTERNATIVES = 3;
/** How many findings each group shows before a "Show more" button, so huge vaults stay quick. */
const PAGE_SIZE = 50;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Scans the notes and lists footnote problems, with a way to fix each one. */
export class FootnoteReportModal extends Modal {
	constructor(
		app: App,
		private readonly plugin: FootnoteCheckerPlugin,
		private readonly files: readonly TFile[],
		private readonly scopeLabel: string,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass('footnote-checker-modal');
		this.setTitle(`Footnotes in ${this.scopeLabel}`);
		void this.run();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private async run(): Promise<void> {
		const status = this.contentEl.createDiv({ cls: 'footnote-checker-summary', text: 'Checking footnotes…' });
		try {
			const findings = await collectFindings(this.app, this.files, this.plugin.scanOptions());
			if (!this.modalEl.isConnected) return;
			const notes = new Set(findings.map((finding) => finding.path)).size;
			status.setText(
				findings.length === 0
					? `Every footnote in ${plural(this.files.length, 'note')} is in order.`
					: `${plural(findings.length, 'footnote problem')} in ${plural(notes, 'note')}, out of ${plural(this.files.length, 'note')} checked.`,
			);
			GROUPS.forEach((group) => this.renderGroup(group, findings.filter((finding) => finding.kind === group.kind)));
		} catch (error) {
			console.error('Footnote Checker: the check failed', error);
			status.setText(`The check failed: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	private renderGroup(group: (typeof GROUPS)[number], findings: readonly Finding[]): void {
		if (findings.length === 0) return;
		const section = this.contentEl.createDiv({ cls: 'footnote-checker-group' });
		section.createEl('h3', { text: `${group.title} (${findings.length})` });
		section.createEl('p', { cls: 'setting-item-description', text: group.hint });
		this.renderPage(section.createDiv(), findings, 0);
	}

	private renderPage(list: HTMLElement, findings: readonly Finding[], from: number): void {
		findings.slice(from, from + PAGE_SIZE).forEach((finding) => this.renderFinding(list, finding));
		const rest = findings.length - from - PAGE_SIZE;
		if (rest <= 0) return;
		const more = list.createEl('button', { text: `Show ${Math.min(rest, PAGE_SIZE)} more`, cls: 'footnote-checker-more' });
		more.addEventListener('click', () => {
			more.remove();
			this.renderPage(list, findings, from + PAGE_SIZE);
		});
	}

	private placeLink(parent: HTMLElement, finding: Finding, line: number): void {
		const link = parent.createEl('a', { text: `${finding.path}, line ${line}`, cls: 'internal-link' });
		link.addEventListener('click', (event) => {
			event.preventDefault();
			void this.openPlace(finding.path, line);
		});
	}

	private renderFinding(parent: HTMLElement, finding: Finding): void {
		const row = parent.createDiv({ cls: 'footnote-checker-row' });

		const head = row.createDiv({ cls: 'footnote-checker-row-head' });
		head.createSpan({ cls: 'footnote-checker-label', text: `[^${finding.label}]` });
		this.placeLink(head, finding, finding.line);
		if (finding.refCount > 1) head.createSpan({ cls: 'footnote-checker-muted', text: `Used ${finding.refCount} times in this note` });

		if (finding.kind === 'duplicate') {
			const list = row.createDiv({ cls: 'footnote-checker-defs' });
			finding.defs.forEach((def) => {
				const item = list.createDiv({ cls: 'footnote-checker-context' });
				this.placeLink(item, finding, def.line);
				item.createSpan({ text: def.text === '' ? ' (no text)' : ` ${def.text}` });
			});
		} else {
			const quote = row.createDiv({ cls: 'footnote-checker-context' });
			if (finding.context.before !== '') quote.createSpan({ text: finding.context.before });
			quote.createSpan({ cls: 'footnote-checker-marker', text: finding.context.shown });
			if (finding.context.after !== '') quote.createSpan({ text: finding.context.after });
		}

		const note = row.createDiv({ cls: 'footnote-checker-note' });
		const controls = row.createDiv({ cls: 'footnote-checker-controls' });
		const run = (action: FixAction, done: string) => (button: HTMLButtonElement) => {
			button.disabled = true;
			void this.fix(finding, action, done, row, note);
		};

		switch (finding.kind) {
			case 'missing':
				this.renderTextBox(controls, `Write the text of footnote [^${finding.label}]`, 'Add footnote', (body) =>
					this.fix(finding, { type: 'add', body }, `Added footnote [^${finding.label}] to ${finding.path}.`, row, note),
				);
				finding.alternatives.slice(0, MAX_ALTERNATIVES).forEach((alternative) => {
					const choice = controls.createDiv({ cls: 'footnote-checker-alternative' });
					const button = choice.createEl('button', { text: `Point to [^${alternative.label}] instead` });
					choice.createSpan({ cls: 'footnote-checker-muted', text: alternative.text === '' ? 'Not used yet, and has no text.' : `Not used yet: ${alternative.text}` });
					button.addEventListener('click', () =>
						run({ type: 'retarget', toLabel: alternative.label }, `Changed the marker to [^${alternative.label}].`)(button),
					);
				});
				this.renderConfirm(controls, finding.refCount === 1 ? 'Remove marker' : `Remove ${finding.refCount} markers`, (button) =>
					run({ type: 'remove-markers' }, finding.refCount === 1 ? 'Removed the marker.' : `Removed ${finding.refCount} markers.`)(button),
				);
				break;
			case 'unused':
				this.renderConfirm(controls, 'Delete footnote', (button) => run({ type: 'delete' }, `Deleted footnote [^${finding.label}].`)(button));
				break;
			case 'duplicate': {
				const merge = controls.createEl('button', { text: `Merge into one`, cls: 'mod-cta' });
				merge.addEventListener('click', () => run({ type: 'merge' }, `Merged ${plural(finding.defs.length, 'footnote')} into one, at line ${finding.defs[0]?.line ?? 1}.`)(merge));
				break;
			}
			case 'empty':
				this.renderTextBox(controls, `Write the text of footnote [^${finding.label}]`, 'Save text', (body) =>
					this.fix(finding, { type: 'fill', body }, `Saved the text of footnote [^${finding.label}].`, row, note),
				);
				break;
		}

		const fine = controls.createEl('button', { text: 'Mark as fine' });
		fine.addEventListener('click', () => {
			fine.disabled = true;
			void this.markFine(finding, row, note);
		});
	}

	/** A box to write footnote text, with a button that saves it. Enter saves too. */
	private renderTextBox(parent: HTMLElement, label: string, buttonText: string, save: (body: string) => Promise<void>): void {
		const editor = parent.createDiv({ cls: 'footnote-checker-editor' });
		const input = editor.createEl('input', { type: 'text', cls: 'footnote-checker-input', attr: { placeholder: 'Footnote text', 'aria-label': label } });
		const button = editor.createEl('button', { text: buttonText, cls: 'mod-cta' });
		const update = () => {
			button.disabled = cleanBody(input.value) === '';
		};
		update();
		input.addEventListener('input', update);
		input.addEventListener('keydown', (event) => {
			if (event.key === 'Enter' && !button.disabled) {
				event.preventDefault();
				button.click();
			}
		});
		button.addEventListener('click', () => {
			button.disabled = true;
			void save(input.value);
		});
	}

	/** A button that asks to be clicked a second time before it removes anything. */
	private renderConfirm(parent: HTMLElement, text: string, act: (button: HTMLButtonElement) => void): void {
		const button = parent.createEl('button', { text });
		const armed = { value: false };
		button.addEventListener('click', () => {
			if (!armed.value) {
				armed.value = true;
				button.setText('Click again to confirm');
				button.addClass('mod-warning');
				return;
			}
			act(button);
		});
	}

	private finish(row: HTMLElement, note: HTMLElement, message: string): void {
		row.addClass('footnote-checker-done');
		row.querySelectorAll('.footnote-checker-controls').forEach((el) => el.remove());
		note.setText(message);
	}

	private async fix(finding: Finding, action: FixAction, done: string, row: HTMLElement, note: HTMLElement): Promise<void> {
		try {
			const outcome: FixOutcome = await applyFix(this.app, finding, action);
			if (outcome === 'fixed') {
				this.finish(row, note, done);
				this.plugin.refreshStatusBar();
				return;
			}
			this.finish(
				row,
				note,
				outcome === 'gone'
					? `${finding.path} no longer exists.`
					: `Nothing was saved, because this footnote changed since the check. Run the check again to see it as it is now.`,
			);
		} catch (error) {
			console.error('Footnote Checker: could not save the fix', error);
			note.setText(`Could not save the fix: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	private async markFine(finding: Finding, row: HTMLElement, note: HTMLElement): Promise<void> {
		await this.plugin.markFine(finding.id);
		this.finish(row, note, 'Marked as fine. It will not be listed again. You can undo this in settings.');
	}

	private async openPlace(path: string, line: number): Promise<void> {
		const file = this.app.vault.getFileByPath(path);
		if (file === null) {
			new Notice(`${path} no longer exists.`);
			return;
		}
		this.close();
		await this.app.workspace.getLeaf(false).openFile(file, { eState: { line: line - 1 } });
	}
}
