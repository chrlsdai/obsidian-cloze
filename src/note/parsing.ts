import {
    EMBED_SELECTOR,
    METADATA_SELECTOR,
    Note,
    NOTE_MARKER_PREFIX,
    NOTE_SELECTOR,
} from "./schema";

/**
 * Thrown when a note callout's DOM structure is not what the parser expects.
 * Usually indicates malformed callout syntax in the source note.
 */
export class MalformedNoteError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "MalformedNoteError";
    }
}

/**
 * Thrown when a note-metadata block contains invalid or inconsistent values.
 * Always points to something the user needs to fix in their note content.
 */
export class InvalidMetadataError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "InvalidMetadataError";
    }
}

/** A parsed note paired with its index in the file's locateNotes() output. */
export interface MarkedNote {
    note: Note;
    locationIndex: number;
}

export interface MarkedParseResult {
    /** Cards that carried a location marker, in document order. */
    notes: MarkedNote[];
    /** Cards in this file that had no usable marker and were not parsed. */
    skippedCount: number;
}

/**
 * Finds every `note` callout in `documentEl` and parses each into a {@link Note}.
 *
 * @param documentEl - A rendered HTML element.
 * @returns Array of parsed {@link Note} objects (may be empty).
 */
export function parseNotesFromElement(documentEl: HTMLElement): Note[] {
    assertElement(documentEl);
    return Array.from(
        documentEl.querySelectorAll<HTMLElement>(NOTE_SELECTOR),
        el => parseNoteFromElement(el)
    );
}

/**
 * Parses the cards in a document rendered from markNoteHeaders() output,
 * pairing each with the location index read from its title marker.
 *
 * A card without a usable marker can't be traced back to the file, so it is
 * skipped and counted rather than parsed — for example a card inside a list
 * item, which locateNotes() doesn't find. Cards inside content embedded from
 * another note are ignored without being counted, since they sync from their
 * own file.
 *
 * @param documentEl - The rendered output of markNoteHeaders().
 */
export function parseMarkedNotes(documentEl: HTMLElement): MarkedParseResult {
    assertElement(documentEl);

    const notes: MarkedNote[] = [];
    const seen = new Set<number>();
    let skippedCount = 0;

    for (const el of documentEl.querySelectorAll<HTMLElement>(NOTE_SELECTOR)) {
        if (el.closest(EMBED_SELECTOR)) continue;

        const locationIndex = readNoteMarker(el);
        if (locationIndex === null || seen.has(locationIndex)) {
            skippedCount++;
            continue;
        }
        seen.add(locationIndex);
        notes.push({ note: parseNoteFromElement(el), locationIndex });
    }
    return { notes, skippedCount };
}

/** Returns the location index in a card's title marker, or null if it has none. */
function readNoteMarker(cardEl: HTMLElement): number | null {
    const title = cardEl
        .querySelector(':scope > .callout-title .callout-title-inner')
        ?.textContent?.trim() ?? '';
    if (!title.startsWith(NOTE_MARKER_PREFIX)) return null;
    return parseStrictInt(title.slice(NOTE_MARKER_PREFIX.length));
}

function assertElement(documentEl: HTMLElement): void {
    if (
        typeof documentEl !== 'object' ||
        documentEl === null ||
        !(documentEl as unknown as Node).instanceOf?.(HTMLElement)
    ) {
        throw new TypeError(`documentEl must be an HTMLElement, got ${typeof documentEl}`);
    }
}

/**
 * Parses a single `.callout[data-callout="note"]` element into a {@link Note}.
 *
 * @param cardEl - The card callout DOM element to parse.
 * @returns A parsed {@link Note}.
 *
 * @throws {MalformedNoteError} if the callout-content block is missing,
 *         if multiple metadata blocks are found, or if metadata contains an
 *         invalid or duplicate `id`.
 */
function parseNoteFromElement(cardEl: HTMLElement): Note {
    const contentEl = cardEl.querySelector<HTMLElement>('.callout-content');
    if (!contentEl) {
        throw new MalformedNoteError(
            `Note is missing a callout-content block. `
        );
    }

    const metadataEls = contentEl.querySelectorAll<HTMLElement>(METADATA_SELECTOR);
    if (metadataEls.length > 1) {
        throw new MalformedNoteError(
            `Note contains ${metadataEls.length} metadata blocks, expected at most 1. `
        );
    }

    const metadata = metadataEls[0]
        ? parseMetadata(metadataEls[0])
        : { id: undefined, noteFields: {}, tags: [] };

    // Clone and strip the metadata block to isolate note body content.
    const textElement = contentEl.cloneNode(true) as HTMLElement;
    textElement.querySelector(METADATA_SELECTOR)?.remove();

    return { ...metadata, textElement };
}

/**
 * Extracts `id`, `tags`, and additional key-value fields from a
 * `note-metadata` sub-callout. Fields must be in `key: value` format,
 * one per line.
 *
 * @param metadataEl - The `note-metadata` callout element to parse.
 * @throws {NoteParseError} if `id` appears more than once, or if its
 *         value is not a valid integer.
 */
function parseMetadata(metadataEl: HTMLElement): Pick<Note, 'id' | 'noteFields' | 'tags'> {
    const noteFields: Record<string, string> = {};
    let id: number | undefined;
    let tags: string[] = [];

    for (const line of (metadataEl.textContent ?? '').split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        const sep = trimmed.indexOf(':');
        if (sep <= 0) continue;

        const key = trimmed.slice(0, sep).trim();
        const value = trimmed.slice(sep + 1).trim();
        if (!key) continue;

        if (key === 'id') {
            if (id !== undefined) {
                throw new InvalidMetadataError(
                    `Note has a duplicate "id" field in its metadata.`
                );
            }
            const parsed = parseStrictInt(value);
            if (parsed === null) {
                throw new InvalidMetadataError(
                    `Note has an invalid id value: "${value}". Expected a non-negative integer. ` +
                    `If this was assigned by Anki, restore the original numeric value.`
                );
            }
            id = parsed;
        } else if (key === 'tags') {
            tags = parseTags(value);
        } else {
            noteFields[key] = value;
        }
    }

    return { id, noteFields, tags };
}

/**
 * Parses a string as a strict non-negative decimal integer (digits only).
 * Returns `null` for any invalid input, avoiding `parseInt`'s silent
 * truncation (e.g. `"123abc"` → `123`).
 */
function parseStrictInt(value: string): number | null {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const n = Number(trimmed);
    return Number.isSafeInteger(n) ? n : null;
}

/**
 * Parses a whitespace- and/or comma-separated string of tags into a
 * deduplicated set.
 */
function parseTags(text: string): string[] {
    return text.split(/[\s,]+/).filter(Boolean);
}