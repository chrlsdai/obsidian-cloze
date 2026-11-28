# Changelog

### 1.0.0 — Initial Release

First release of Obsidian Cloze.

#### Included

- `[!note]` callout block as the card format
- `{cloze}`, `{1:cloze}`, `{cloze::hint}`, and `{1:cloze::hint}` syntax
- In-editor visual highlighting of cloze spans via markdown post-processor
- Optional nested `[!note-metadata]` block for `id`, `tags`, and extra fields
- Sync via AnkiConnect: add new cards, update existing cards
- Incremental sync — only files modified since last run are processed
- **Reset Cache** command to force a full vault re-scan
- Settings: deck name, model name, and scan folder, with live Anki suggestions

---

### 1.0.1
- **Source field setting:** An optional Anki field name can now be specified in settings. When set, a link back to the originating Obsidian file is automatically written to that field on every sync.
- **Per-file sync cache:** The sync cache now tracks each file individually rather than recording a single global timestamp, so a partial sync failure no longer causes already-synced files to be reprocessed on the next run.

---

### 1.1.0

#### Added
- **Tag floating notes command:** Tags every Anki note in the configured deck whose ID no longer appears in the vault with `obsidian-floating`, so orphaned cards can be found and cleaned up in Anki. Nothing is deleted.
- **Image embeds:** `![[image]]` embeds (png, jpg, jpeg, gif, svg, webp) in a card are uploaded to Anki's media collection and shown on the card. Identical images are uploaded only once.

#### Changed
- **Tags sync on every update:** Editing or removing tags in a card's `[!note-metadata]` block now updates the note in Anki on the next sync. Previously tags were only sent when a card was first created. Obsidian is the source of truth: tags added to a note in Anki are replaced, except Anki's own `leech` and `marked` tags, which are kept.
- **Only Markdown files are scanned:** Sync and **Tag floating notes** now skip images, PDFs, and other non-Markdown files instead of reading them as text.
- **Faster updates:** All updates to existing cards in a file are sent to Anki in a single request.
- **Sentence-case names:** Commands are now **Sync vault**, **Reset cache**, and **Tag floating notes**, and the settings page has an **Anki sync** heading. Command IDs are unchanged, so existing hotkeys keep working.
- **Card styling:** Simplified the card callout styles and removed the custom callout icon.
- **Reset cache clears images too:** **Reset cache** now also clears the image cache, so the next sync re-uploads every image as well as re-processing every file.

#### Fixed
- **Special characters in clozes:** `&`, `<`, and `>` inside a cloze answer (e.g. `{R & D}`) are no longer escaped twice, so they display correctly in Anki instead of as `&amp;`.
- **Colons in cloze answers:** Answers containing a single colon, such as `{The ratio is 3:4}`, are now recognized as clozes. Only `::` separates a hint.
- **Example cards in code blocks:** A `> [!note]` inside a code block no longer makes the whole file fail to sync. Each card is now matched to its exact place in the file instead of by counting, which also rules out IDs being written to the wrong card. Cards that can't be traced to a line, such as a card inside a list item, are skipped with a notice naming the file instead of failing the file.
- **Nested `[!note]` callouts:** A `[!note]` callout inside another callout is no longer treated as a card, which previously could make the whole file fail to sync.
- **Metadata block insertion:** When the plugin adds a `[!note-metadata]` block to a card, it now adds a separator line so the card's remaining text isn't pulled into the metadata block.
- **Partial sync failures:** If Anki rejects one card in a file (e.g. a duplicate), the IDs of the cards that were added are still written back, so they are not duplicated on the next sync.
- **Missing images after switching Anki profiles:** Each sync, even one with no changed files, now checks which uploaded images Anki actually has and re-uploads any that are missing straight from the vault, repairing existing cards without re-syncing their files. Previously an image uploaded to one profile (or later deleted from Anki) was never uploaded again, leaving cards with broken images.
- **Successful updates reported as errors:** Updating existing cards no longer shows an error when Anki accepted every update.
