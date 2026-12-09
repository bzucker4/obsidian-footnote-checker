# Footnote Checker: release notes and Obsidian submission

## Release notes for 1.0.0 (paste into the release's description)

First release.

- Checks the footnotes in every note, or just the current one, and lists four kinds of problems: markers with no footnote, footnotes no marker points to, labels used for more than one footnote, and empty footnotes.
- Shows each marker in its sentence and each footnote's text.
- Fixes from the report: write a missing footnote, point a marker at a footnote nothing uses yet, remove stray markers, delete unused footnotes, merge footnotes that share a label, and fill in empty ones.
- Handles footnotes over several indented lines, labels in any case and Windows line breaks. Leaves out code, math, properties and comments.
- Reads each note again before saving and saves nothing if the footnote changed since the check. Deleting asks for a second click.
- "Mark as fine" for footnotes you want to keep, and a count in the status bar for the current note.
- No network use at all.

Requires Obsidian 1.5.7 or later. Works on desktop and mobile.

## Obsidian community submission (community.obsidian.md)

- Repository: bzucker4/obsidian-footnote-checker
- Plugin ID: footnote-checker (not in the community list as of Dec 9, 11,428 plugins)
- Name: Footnote Checker
- Author: Brian Zucker
- Funding URL: https://github.com/sponsors/bzucker4 (set in manifest.json; GitHub also reads .github/FUNDING.yml for the repo's Sponsor button)
- Description (from manifest.json, 148 characters, ends with a period):
  Find footnote markers with no footnote, footnotes nothing points to, labels used twice and empty footnotes across your vault, and fix them in place.
- Release 1.0.0 needs main.js, manifest.json and styles.css attached (the Release workflow does this when the release is published).
- README says there is no network use.
