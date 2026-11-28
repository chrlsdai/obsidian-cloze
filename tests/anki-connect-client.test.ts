/**
 * Tests for AnkiConnectClient methods that do more than forward a request.
 */

import { requestUrl } from 'obsidian';
import { AnkiConnectClient } from '../src/anki/connect-client';

const mockRequestUrl = requestUrl as jest.Mock;

function respondWith(result: unknown): void {
    mockRequestUrl.mockResolvedValueOnce({ json: { result, error: null } });
}

describe('fetchNoteTags — reading current tags before an update', () => {
    it('maps each note ID to its Anki tags', async () => {
        respondWith([
            { noteId: 1, tags: ['a', 'leech'] },
            { noteId: 2, tags: [] },
        ]);

        const tags = await new AnkiConnectClient().fetchNoteTags([1, 2]);

        expect(tags).toEqual(new Map([[1, ['a', 'leech']], [2, []]]));
    });

    it('omits notes that no longer exist in Anki (AnkiConnect returns an empty object)', async () => {
        respondWith([{ noteId: 1, tags: ['a'] }, {}, null]);

        const tags = await new AnkiConnectClient().fetchNoteTags([1, 2, 3]);

        expect(tags).toEqual(new Map([[1, ['a']]]));
    });

    it('sends a notesInfo request for the given IDs', async () => {
        respondWith([]);

        await new AnkiConnectClient().fetchNoteTags([5, 6]);

        const calls = mockRequestUrl.mock.calls;
        const body = JSON.parse(calls[calls.length - 1][0].body);
        expect(body).toMatchObject({ action: 'notesInfo', params: { notes: [5, 6] } });
    });
});
