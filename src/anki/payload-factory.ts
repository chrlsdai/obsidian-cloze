import { Note, NoteContext } from "../note/schema";
import { AddNotesPayload, UpdateNotesPayload } from "./connect-client";
import { convertHtml, buildObsidianOpenUrl } from "./html-processing";
import { MediaResolutionContext } from "./media";


export interface NoteModel {
    name: string;
    fields: readonly string[];
}

export interface AnkiConfig {
    deckName: string;
    noteModel: NoteModel;
    sourceField: string;
}

/** Builds AnkiConnect request payloads from parsed notes. */
export class AnkiPayloadFactory {
    constructor(
        private readonly config: AnkiConfig,
        private readonly ctx: NoteContext,
        private readonly mediaCtx: MediaResolutionContext,
    ) { }

    // ── Public API ───────────────────────────────────────────────────────────────

    /** Builds the payload for adding brand-new notes to Anki. */
    async buildAddNotesPayload(notes: Note[]): Promise<AddNotesPayload> {
        return {
            notes: await Promise.all(notes.map(async (note) => ({
                deckName: this.config.deckName,
                modelName: this.config.noteModel.name,
                fields: await this.buildFields(note),
                tags: transformTags(note.tags),
            }))),
        };
    }

    /**
     * Builds the payload for updating existing Anki notes.
     *
     * Each note's tags are replaced with its Obsidian tags. Anki-managed tags
     * (see {@link PRESERVED_ANKI_TAGS}) found in `currentTags` are kept, so a
     * sync never clears a card's leech or marked status.
     *
     * @param notes       - Notes to update; each must have an `id`.
     * @param currentTags - The notes' current Anki tags, keyed by note ID.
     * @throws {Error} If any `note` is missing an `id`.
     */
    async buildUpdateNotesPayload(
        notes: Note[],
        currentTags: ReadonlyMap<number, readonly string[]> = new Map(),
    ): Promise<UpdateNotesPayload> {
        return {
            notes: await Promise.all(notes.map(async (note) => {
                if (note.id === undefined) {
                    throw new Error('Cannot build an update payload: note has no id.');
                }
                return {
                    id: note.id,
                    fields: await this.buildFields(note),
                    tags: mergePreservedTags(
                        transformTags(note.tags),
                        currentTags.get(note.id) ?? [],
                    ),
                };
            })),
        };
    }

    private async buildFields(note: Note): Promise<Record<string, string>> {
        const [firstField] = this.config.noteModel.fields;

        if (!firstField) {
            throw new Error('NoteModel must define at least one field.');
        }

        const { sourceField } = this.config;

        return {
            [firstField]: await convertHtml(note.textElement, this.ctx, this.mediaCtx),
            ...note.noteFields,
            ...(sourceField ? {
                [sourceField]: `<a href="${buildObsidianOpenUrl(
                    this.ctx.vaultName,
                    this.ctx.filePath
                )}">` + `${this.ctx.fileName}</a>`,
            } : {}),
        };
    }
}

/**
 * Tags Anki itself manages. They are kept on a note when its tags are
 * replaced during an update, even though they don't appear in Obsidian.
 * Compared case-insensitively, as Anki does.
 */
export const PRESERVED_ANKI_TAGS: ReadonlySet<string> = new Set(['leech', 'marked']);

/** Appends any preserved Anki tags from `ankiTags` that `obsidianTags` lacks. */
function mergePreservedTags(
    obsidianTags: string[],
    ankiTags: readonly string[],
): string[] {
    const present = new Set(obsidianTags.map(t => t.toLowerCase()));
    const kept = ankiTags.filter(t => {
        const lower = t.toLowerCase();
        return PRESERVED_ANKI_TAGS.has(lower) && !present.has(lower);
    });
    return [...obsidianTags, ...kept];
}

/**
 * Converts obsidian to Anki-readable tags, e.g. `#foo/bar` to `foo::bar`.
 */
function transformTags(tags: string[]): string[] {
    return tags.map(
        token => token.replace(/^#/, '').replace(/\//g, '::')
    )
}