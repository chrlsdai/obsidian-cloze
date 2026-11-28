# Obsidian Cloze

Author Anki cloze flashcards as `[!note]` callout blocks in Obsidian, preview them with visual highlights, and sync to Anki via AnkiConnect.

---

## Requirements

- [Anki](https://apps.ankiweb.net/) with the [AnkiConnect](https://ankiweb.net/shared/info/2055492159) add-on installed and running

---

## Writing Cards

Cards are written as `[!note]` callouts. Wrap cloze deletions in curly braces:

```markdown
> [!note]-
> The capital of France is {Paris}.
```

The `> [!note]` line must start at the beginning of a line. Cards indented inside a list item or nested inside another callout are not synced, and `[!note]` examples inside code blocks are ignored.

### Cloze syntax

| Syntax | Result |
|---|---|
| `{text}` | Auto-numbered cloze |
| `{1:text}` | Explicitly numbered cloze |
| `{text::hint}` | Cloze with a hint |
| `{1:text::hint}` | Numbered cloze with a hint |

### Metadata block

Attach an optional nested `[!note-metadata]` callout to store the Anki note ID, tags, and extra fields:

```markdown
> [!note]-
> The powerhouse of the cell is the {mitochondria}.
>
>> [!note-metadata]-
>> id: 1234567890
>> tags: biology, cell
```

> **Note:** The `id` field is written automatically by the plugin after the first sync. Do not edit it manually.

Tags are synced on every update, and Obsidian is the source of truth: a note's tags in Anki are replaced with the tags listed here. Anki's own `leech` and `marked` tags are kept.

---

## Syncing

1. Open the Command Palette (`Ctrl/Cmd + P`).
2. Run **Obsidian Cloze: Sync vault**.

The plugin scans for files modified since the last sync, adds new cards to Anki, and updates existing ones. A status bar item shows live progress.

To force a full re-scan of all files and re-upload all images, run **Obsidian Cloze: Reset cache**.

Images embedded with `![[image.png]]` are uploaded to Anki's media collection. Each sync checks that previously uploaded images still exist in Anki and re-uploads any that are missing, for example after switching Anki profiles.

Deleting a card in Obsidian does not delete it from Anki. To find such cards, run **Obsidian Cloze: Tag floating notes**: every note in the configured deck whose ID no longer appears in the scanned files is tagged `obsidian-floating` in Anki, where you can review and delete them. Nothing is deleted automatically.

---

## Settings

| Setting | Description | Default |
|---|---|---|
| **Deck name** | Anki deck to sync cards into | `Default` |
| **Model name** | Anki note type to use | `Cloze` |
| **Scan folder** | Vault folder to scan (empty = entire vault) | *(empty)* |
| **Source field** | Optional Anki field that receives a link back to the card's Obsidian file (empty = disabled) | *(empty)* |

---

## License

MIT