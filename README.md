# Footnote Checker

Footnotes break quietly. A marker like `[^2]` with no footnote behind it shows up in your note as plain text. A footnote that no marker points to is never shown at all in reading view or on Obsidian Publish, so its text is lost without you noticing. Two footnotes with the same label leave one of them hidden, and a footnote with a label but no text leaves a blank line at the bottom of the page.

This plugin checks the footnotes in every note, lists what is wrong, and lets you fix each one from the list.

## Features

- **Finds four kinds of footnote problems:**
  - **Markers with no footnote:** `[^2]` in the text, but no `[^2]:` anywhere in the note.
  - **Footnotes nothing points to:** a `[^9]:` footnote that no marker in the note uses.
  - **Labels used for more than one footnote:** two `[^1]:` footnotes in one note.
  - **Empty footnotes:** `[^3]:` with no text after it.
- **Shows each marker in its sentence**, and each footnote's text, so you can tell what it is about without opening the note.
- **Fixes in place:**
  - Write the missing footnote's text and press Enter. It is added after the note's other footnotes, or at the end of the note.
  - When a note has both a marker with no footnote and a footnote nothing points to, as happens after renumbering, it offers **Point to [^3] instead**, with that footnote's text shown, so one click joins them up.
  - Remove a stray marker, delete a footnote nothing points to, merge footnotes that share a label, or give an empty footnote its text.
  - **Merge into one** keeps the first footnote where it is. Text the others add is kept as extra paragraphs of it, and exact copies are dropped.
- **Understands real notes:** footnotes that run over several indented lines, labels in any case (`[^Note]` and `[^note]` are the same footnote), and Windows line breaks. Footnotes in code blocks, inline code, math blocks, properties, `%% comments %%` and `<!-- HTML comments -->` are left out, and so are inline footnotes like `^[text]`, which cannot break this way.
- **Safe saving:** each note is read again just before saving. If the footnote changed since the check, nothing is saved and the report tells you so. Deleting a footnote or removing markers asks you to click a second time.
- **Mark as fine:** keep a footnote as it is and it is not listed again.
- **Status bar count:** shows how many footnote problems the current note has. Click it to open the report for that note. You can turn it off.

## Usage

- **Footnote Checker: Check footnotes in all notes**, from the command palette or the ribbon icon.
- **Footnote Checker: Check footnotes in the current note**, or click the count in the status bar.

Click a note's name and line in the report to open it at that spot.

## Settings

- **Flag footnotes nothing points to:** on by default.
- **Flag empty footnotes:** on by default.
- **Folders to skip:** such as your templates folder.
- **Show count in the status bar:** on by default. Desktop only.
- **Footnotes marked as fine:** see how many you have marked, and forget them.

Markers with no footnote and labels used twice are always listed.

## Privacy and network use

This plugin makes no network requests and has no telemetry. Notes are changed only when you click a fix in the report.

## Installation

### Manual

Copy `main.js`, `manifest.json` and `styles.css` into `<your vault>/.obsidian/plugins/footnote-checker/`, then enable the plugin in Settings → Community plugins.

### Development

```bash
npm install
npm test        # unit tests for finding footnotes, judging them, fixing them and saving into a fake vault
npm run lint    # ESLint with eslint-plugin-obsidianmd
npm run build   # type-check and build main.js
```

## Releases

Publishing a GitHub release tagged with the version in `manifest.json` (for example `1.0.0`) runs the Release workflow. It lints, tests and builds the plugin, attests build provenance for `main.js`, and attaches `main.js`, `manifest.json` and `styles.css` to the release. A draft release gets no files until it is published.

## Support

If this plugin saves you time, you can [sponsor me on GitHub](https://github.com/sponsors/bzucker4). Obsidian also shows a support link to the same page on the plugin's listing.

## License

0BSD
