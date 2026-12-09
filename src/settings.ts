import { App, PluginSettingTab, Setting } from 'obsidian';
import type FootnoteCheckerPlugin from './main';

export interface FootnoteCheckerSettings {
	/** List footnotes no marker points to. */
	flagUnused: boolean;
	/** List footnotes with no text. */
	flagEmpty: boolean;
	/** Show how many footnote problems the current note has, in the status bar. */
	showStatusBar: boolean;
	/** Comma- or line-separated folders whose notes are not checked. */
	excludedFolders: string;
	/** Findings the user marked as fine, by id. */
	ignored: string[];
}

export const DEFAULT_SETTINGS: FootnoteCheckerSettings = {
	flagUnused: true,
	flagEmpty: true,
	showStatusBar: true,
	excludedFolders: '',
	ignored: [],
};

// A comma or line break between items in a list setting: matches "," and "\n", rejects ";".
// https://regex101.com/?regex=%5B%2C%5Cn%5D&flags=g&testString=Templates%2C%20Archive%0AInbox
const LIST_SEPARATOR = /[,\n]/;
// Slashes at the start or end of a folder path: matches both "/" in "/Templates/", rejects the "/" in "a/b".
// https://regex101.com/?regex=%5E%5C%2F%2B%7C%5C%2F%2B%24&flags=g&testString=%2FTemplates%2F
const EDGE_SLASHES = /^\/+|\/+$/g;

/** Items of a comma- or line-separated setting, trimmed, without empty ones. */
export const splitList = (value: string) =>
	value
		.split(LIST_SEPARATOR)
		.map((item) => item.trim())
		.filter((item) => item !== '');

/** Folders to skip, lowercase, without leading or trailing slashes. */
export const excludedFolders = (settings: FootnoteCheckerSettings) => splitList(settings.excludedFolders).map((folder) => folder.toLowerCase().replace(EDGE_SLASHES, ''));

/** Whether a note's path is inside one of the folders. Folder names compare without case. */
export function isInFolders(path: string, folders: readonly string[]): boolean {
	const lower = path.toLowerCase();
	return folders.some((folder) => folder !== '' && lower.startsWith(`${folder}/`));
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export class FootnoteCheckerSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: FootnoteCheckerPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const settings = this.plugin.settings;
		const save = async () => {
			await this.plugin.saveSettings();
			this.plugin.refreshStatusBar();
		};

		new Setting(containerEl).setName('What to flag').setHeading();

		new Setting(containerEl)
			.setName('Flag footnotes nothing points to')
			.setDesc('List footnotes whose label no marker in the note uses. Their text is never shown in reading view. Markers with no footnote, and labels defined twice, are always listed.')
			.addToggle((toggle) =>
				toggle.setValue(settings.flagUnused).onChange(async (value) => {
					settings.flagUnused = value;
					await save();
				}),
			);

		new Setting(containerEl)
			.setName('Flag empty footnotes')
			.setDesc('List footnotes that have a label but no text, like "[^2]:" on its own.')
			.addToggle((toggle) =>
				toggle.setValue(settings.flagEmpty).onChange(async (value) => {
					settings.flagEmpty = value;
					await save();
				}),
			);

		new Setting(containerEl)
			.setName('Folders to skip')
			.setDesc('Comma-separated or one per line, such as "Templates". Notes in these folders and their subfolders are not checked.')
			.addTextArea((text) =>
				text.setValue(settings.excludedFolders).onChange(async (value) => {
					settings.excludedFolders = value;
					await save();
				}),
			);

		new Setting(containerEl).setName('Display').setHeading();

		new Setting(containerEl)
			.setName('Show count in the status bar')
			.setDesc('Show how many footnote problems the current note has. Click it to open the report for that note. Desktop only.')
			.addToggle((toggle) =>
				toggle.setValue(settings.showStatusBar).onChange(async (value) => {
					settings.showStatusBar = value;
					await save();
				}),
			);

		new Setting(containerEl).setName('Marked as fine').setHeading();

		new Setting(containerEl)
			.setName('Footnotes marked as fine')
			.setDesc(
				settings.ignored.length === 0
					? 'None. Footnotes you mark as fine in the report are not listed again.'
					: `${plural(settings.ignored.length, 'footnote')} marked. They are not listed in the report.`,
			)
			.addButton((button) =>
				button
					.setButtonText('Forget all')
					.setDisabled(settings.ignored.length === 0)
					.onClick(async () => {
						settings.ignored = [];
						await save();
						this.display();
					}),
			);
	}
}
