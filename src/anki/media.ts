import { createHash } from "crypto";
import type { App, FileSystemAdapter, TFile } from "obsidian";
import { NoteContext } from "../note/schema";
import { AnkiConnectClient } from "./connect-client";

/** Image extensions eligible for upload; other embed types (audio/video/PDF) are left untouched. */
const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "svg", "webp"]);

/**
 * Two-level, content-addressed cache persisted alongside the plugin's other
 * data so identical image content is never re-hashed or re-uploaded twice.
 */
export interface MediaCache {
    /** Vault path -> last-hashed mtime/hash, so an unchanged file skips a re-read. */
    fileHashes: Record<string, { mtime: number; hash: string }>;
    /** Content hash -> Anki upload record, so identical content is uploaded once. */
    uploads: Record<string, { filename: string; uploadedAt: number }>;
}

export function createEmptyMediaCache(): MediaCache {
    return { fileHashes: {}, uploads: {} };
}

/**
 * Glob matching every filename this plugin uploads: a 64-character SHA-256
 * hex digest plus an extension. Lets {@link reconcileUploads} list only
 * the plugin's own files rather than the user's whole media collection.
 */
export const UPLOAD_FILENAME_PATTERN = `${"?".repeat(64)}.*`;

/**
 * Makes the upload cache match what Anki actually has. Guards against the
 * cache going stale when Anki changes outside the plugin — a profile switch,
 * deleted media, or a restored backup — which would otherwise leave cards
 * with broken images.
 *
 * Each cached upload Anki no longer has is re-uploaded straight from the
 * vault, so existing cards are repaired without re-syncing their files.
 * This uses the hash cache to find a vault file with that content, and only
 * when the file is unchanged since it was hashed. Otherwise the record is
 * dropped, and the image is uploaded the next time a card using it syncs.
 *
 * Costs one request returning filenames only, plus one upload per missing
 * image. If Anki can't be asked, the cache is left as-is so the sync can
 * still proceed.
 */
export async function reconcileUploads({ app, client, cache }: MediaResolutionContext): Promise<void> {
    if (Object.keys(cache.uploads).length === 0) return;

    let present: Set<string>;
    try {
        present = new Set(await client.fetchMediaFileNames(UPLOAD_FILENAME_PATTERN));
    } catch (error: unknown) {
        console.warn(`Could not verify cached media uploads; trusting the cache: ${String(error)}`);
        return;
    }

    for (const [hash, record] of Object.entries(cache.uploads)) {
        if (present.has(record.filename)) continue;
        delete cache.uploads[hash];

        const source = findUnchangedSource(hash, app, cache);
        if (!source) continue;
        try {
            await storeFile(source, record.filename, app, client);
            cache.uploads[hash] = { filename: record.filename, uploadedAt: Date.now() };
        } catch (error: unknown) {
            console.warn(`Could not re-upload "${source.path}" to Anki: ${String(error)}`);
        }
    }
}

/**
 * Returns a vault file whose cached hash is `hash` and whose mtime still
 * matches the cache, i.e. whose content is known to be unchanged.
 */
function findUnchangedSource(hash: string, app: App, cache: MediaCache): TFile | null {
    for (const [path, entry] of Object.entries(cache.fileHashes)) {
        if (entry.hash !== hash) continue;
        const file = app.vault.getFileByPath(path);
        if (file && file.stat.mtime === entry.mtime) return file;
    }
    return null;
}

/** Asks Anki to copy `file` from the vault into its media collection as `filename`. */
async function storeFile(
    file: TFile,
    filename: string,
    app: App,
    client: AnkiConnectClient,
): Promise<void> {
    const absolutePath = (app.vault.adapter as FileSystemAdapter).getFullPath(file.path);
    await client.storeMediaFile(filename, absolutePath);
}

/** A dependency bundle threaded through the payload-building pipeline. */
export interface MediaResolutionContext {
    app: App;
    client: AnkiConnectClient;
    cache: MediaCache;
}

/**
 * Resolves every image embed in `el` to an Anki media filename, uploading
 * any not-yet-seen content to Anki. Mutates `el` in place, replacing each
 * resolved embed wrapper with a plain `<img src="...">`. Embeds that don't
 * resolve to a vault file, or whose extension isn't an image type, are left
 * untouched.
 */
export async function resolveNoteMedia(
    el: HTMLElement,
    ctx: NoteContext,
    { app, client, cache }: MediaResolutionContext,
): Promise<void> {
    const embeds = [...el.querySelectorAll<HTMLElement>(".internal-embed[src]")];

    for (const embed of embeds) {
        const link = embed.getAttribute("src");
        if (!link) continue;

        const file = app.metadataCache.getFirstLinkpathDest(link, ctx.filePath);
        if (!file || !IMAGE_EXTENSIONS.has(file.extension.toLowerCase())) continue;

        const filename = await resolveUpload(file, app, client, cache);

        const img = createEl("img");
        img.setAttribute("src", filename);
        const alt = embed.getAttribute("alt");
        if (alt) img.setAttribute("alt", alt);
        embed.replaceWith(img);
    }
}

/** Returns the Anki media filename for `file`'s current content, uploading it if needed. */
async function resolveUpload(
    file: TFile,
    app: App,
    client: AnkiConnectClient,
    cache: MediaCache,
): Promise<string> {
    const hash = await hashVaultFile(file, app, cache);

    const existing = cache.uploads[hash];
    if (existing) return existing.filename;

    const filename = `${hash}.${file.extension.toLowerCase()}`;
    await storeFile(file, filename, app, client);
    cache.uploads[hash] = { filename, uploadedAt: Date.now() };
    return filename;
}

/** Returns the content hash of `file`, reusing the cached hash when the file's mtime is unchanged. */
async function hashVaultFile(file: TFile, app: App, cache: MediaCache): Promise<string> {
    const cached = cache.fileHashes[file.path];
    if (cached && cached.mtime === file.stat.mtime) return cached.hash;

    const buffer = await app.vault.readBinary(file);
    const hash = createHash("sha256").update(Buffer.from(buffer)).digest("hex");
    cache.fileHashes[file.path] = { mtime: file.stat.mtime, hash };
    return hash;
}
