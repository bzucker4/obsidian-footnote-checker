import { debounce, Notice, Plugin, TFile } from 'obsidian';
import { FootnoteReportModal } from './report';
import { problemsIn, ScanOptions } from './scan';
import { DEFAULT_SETTINGS, excludedFolders, FootnoteCheckerSettings, FootnoteCheckerSettingTab, isInFolders } from './settings';

/** Wait this long after typing stops before checking the current note's footnotes again. */
const STATUS_BAR_DELAY_MS = 500;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default class FootnoteCheckerPlugin extends Plugin {
	settings: FootnoteCheckerSettings = DEFAULT_SETTINGS;
	private statusBarEl: HTMLElement | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();

		this.addCommand({
			id: 'check-vault',
			name: 'Check footnotes in all notes',
			callback: () => this.checkVault(),
		});

		this.addCommand({
			id: 'check-current-note',
			name: 'Check footnotes in the current note',
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (file === null || file.extension !== 'md') return false;
				if (!checking) this.openReport([file], `"${file.basename}"`);
				return true;
			},
		});

		this.addRibbonIcon('superscript', 'Check footnotes in all notes', () => this.checkVault());
		this.addSettingTab(new FootnoteCheckerSettingTab(this.app, this));

		this.statusBarEl = this.addStatusBarItem();
		this.statusBarEl.addClass('footnote-checker-status-bar');
		this.registerDomEvent(this.statusBarEl, 'click', () => {
			const file = this.app.workspace.getActiveFile();
			if (file !== null && file.extension === 'md') this.openReport([file], `"${file.basename}"`);
		});

		const refresh = debounce(() => this.refreshStatusBar(), STATUS_BAR_DELAY_MS, true);
		this.registerEvent(this.app.workspace.on('file-open', () => this.refreshStatusBar()));
		this.registerEvent(
			this.app.metadataCache.on('changed', (file) => {
				if (file.path === this.app.workspace.getActiveFile()?.path) refresh();
			}),
		);
		this.app.workspace.onLayoutReady(() => this.refreshStatusBar());
	}

	async loadSettings(): Promise<void> {
		const saved = (await this.loadData()) as Partial<FootnoteCheckerSettings> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...saved, ignored: [...(saved?.ignored ?? [])] };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	scanOptions(): ScanOptions {
		const { flagUnused, flagEmpty, ignored } = this.settings;
		return { flagUnused, flagEmpty, ignored: new Set(ignored) };
	}

	async markFine(id: string): Promise<void> {
		if (!this.settings.ignored.includes(id)) this.settings.ignored = [...this.settings.ignored, id];
		await this.saveSettings();
		this.refreshStatusBar();
	}

	/** Count the footnote problems in the current note and show it in the status bar. */
	refreshStatusBar(): void {
		void this.updateStatusBar();
	}

	private async updateStatusBar(): Promise<void> {
		const el = this.statusBarEl;
		if (el === null) return;
		const file = this.app.workspace.getActiveFile();
		const skipped = file !== null && isInFolders(file.path, excludedFolders(this.settings));
		if (!this.settings.showStatusBar || file === null || file.extension !== 'md' || skipped) {
			el.empty();
			el.hide();
			return;
		}
		const text = await this.app.vault.cachedRead(file);
		const problems = problemsIn(text, file.path, this.scanOptions()).length;
		if (this.app.workspace.getActiveFile()?.path !== file.path) return;
		if (problems === 0) {
			el.empty();
			el.hide();
			return;
		}
		el.setText(plural(problems, 'footnote problem'));
		el.setAttr('aria-label', 'Open the footnote report for this note');
		el.show();
	}

	private checkVault(): void {
		const skip = excludedFolders(this.settings);
		const files = this.app.vault.getMarkdownFiles().filter((file) => !isInFolders(file.path, skip));
		if (files.length === 0) {
			new Notice('Footnote Checker: no notes to check.');
			return;
		}
		this.openReport(files, 'all notes');
	}

	private openReport(files: readonly TFile[], label: string): void {
		new FootnoteReportModal(this.app, this, files, label).open();
	}
}
