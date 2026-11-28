import { App, Component, MarkdownRenderer, TFile } from "obsidian";
import { Note, NoteContext, NoteLocation, NoteUpdate } from "./schema";
import { parseMarkedNotes } from "./parsing";
import { locateNotes, applyNoteUpdates, markNoteHeaders } from "./writing";

/**
 * Represents a single Obsidian markdown file containing flashcard notes.
 * Constructed exclusively via {@link NoteFile.load}. Write access is
 * single-use — after one successful write the instance becomes stale and
 * refuses further writes.
 */
export class NoteFile {
    private noteList: Note[] = [];
    private locations: NoteLocation[] = [];
    private isStale = false;
    private markdown: string = '';
    private skipped = 0;

    private constructor(
        private readonly ctx: NoteContext,
        private readonly write: (content: string) => Promise<void>,
    ) { }

    // ── Construction ─────────────────────────────────────────────────────────────

    /**
     * Reads the file, renders its markdown to HTML, and pairs each rendered
     * card with its location in the raw markdown.
     *
     * @param app  - The Obsidian app instance.
     * @param file - The vault file to load.
     * @returns A fully initialised `NoteFile` instance.
     */
    static async load(app: App, file: TFile): Promise<NoteFile> {
        const ctx: NoteContext = {
            vaultName: app.vault.getName(),
            fileName: file.name,
            filePath: file.path
        }
        const instance = new NoteFile(
            ctx,
            (content) => app.vault.modify(file, content),
        );
        await instance.parse(app, file);
        return instance;
    }

    // ── Accessors ────────────────────────────────────────────────────────────────

    get notes(): ReadonlyArray<Note> {
        return this.noteList;
    }

    get context(): NoteContext {
        return this.ctx;
    }

    get needsReload(): boolean {
        return this.isStale;
    }

    /**
     * Number of cards that render in this file but couldn't be traced back to
     * a line in it (e.g. a card inside a list item). They are not in
     * {@link notes} and are not synced.
     */
    get skippedCount(): number {
        return this.skipped;
    }

    // ── Read ─────────────────────────────────────────────────────────────────────

    /**
     * Reads and parses the file, populating `markdown`, `locations`,
     * `noteList`, and `skipped`.
     *
     * Cards are found twice: in the raw Markdown (where IDs get written) and
     * in the rendered HTML (where their content comes from). Rather than
     * pairing the two lists by position, each card's header is marked with
     * its location index in a render-only copy, so every rendered card names
     * its own source location. Located "cards" that never render as a callout
     * (e.g. inside a code block) simply have no rendered match.
     *
     * @param app  - The Obsidian app instance.
     * @param file - The vault file to parse.
     */
    private async parse(app: App, file: TFile): Promise<void> {
        const markdown = await app.vault.read(file);
        const locations = locateNotes(markdown);
        const container = await this.renderToElement(
            app,
            markNoteHeaders(markdown, locations),
            file.path,
        );
        const { notes, skippedCount } = parseMarkedNotes(container);

        const paired = notes.flatMap(({ note, locationIndex }) => {
            const location = locations[locationIndex];
            return location ? [{ note, location }] : [];
        });

        this.markdown = markdown;
        this.locations = paired.map(p => p.location);
        this.noteList = paired.map(p => p.note);
        this.skipped = skippedCount + (notes.length - paired.length);
    }

    /**
     * Renders markdown to an offscreen HTML element via Obsidian's renderer.
     *
     * @param app      - The Obsidian app instance.
     * @param markdown - Raw markdown string to render.
     * @param filePath - Path of the source file, used for resolving links.
     * @returns A `div` element containing the rendered output.
     */
    private async renderToElement(
        app: App,
        markdown: string,
        filePath: string,
    ): Promise<HTMLElement> {
        const container = createDiv();
        const component = new Component();
        component.load();
        try {
            await MarkdownRenderer.render(app, markdown, container, filePath, component);
        } finally {
            component.unload();
        }
        return container;
    }

    // ── Write ────────────────────────────────────────────────────────────────────

    /**
     * Applies field updates to notes and writes the result back to disk.
     * Marks the instance stale after a successful write.
     *
     * @param updates - One record per note in document order. Each record maps
     *   field names to their new values; an empty record skips that note.
     *   Must have the same length as {@link notes}.
     * @throws {NoteFileStaleError} If the instance has already written to disk.
     * @throws {RangeError} If `updates.length` does not match `notes.length`.
     */
    async updateNotes(updates: Array<NoteUpdate>): Promise<void> {
        this.assertFresh();

        if (updates.length !== this.noteList.length) {
            throw new RangeError(
                `updates length ${updates.length} does not match note count ${this.noteList.length}.`,
            );
        }

        let result = this.markdown;
        for (const idx of [...updates.keys()].sort((a, b) => b - a)) {
            const fields = updates[idx];
            if (fields === undefined) continue;
            if (Object.keys(fields).length === 0) continue;
            const location = this.locations[idx];
            if (!location) {
                throw new Error(`Internal error: missing location at note index ${idx}. This is a bug in NoteFile.`);
            }
            result = applyNoteUpdates(result, location, fields);
        }

        if (result === this.markdown) return;

        await this.write(result);
        this.isStale = true;
    }

    // ── Guard ────────────────────────────────────────────────────────────────────

    private assertFresh(): void {
        if (this.isStale) {
            throw new NoteFileStaleError();
        }
    }
}

export class NoteFileStaleError extends Error {
    constructor() {
        super(
            `This NoteFile instance is stale. ` +
            `Call NoteFile.load() to get a fresh instance before writing again.`,
        );
        this.name = "NoteFileStaleError";
    }
}