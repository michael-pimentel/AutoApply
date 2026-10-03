import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ResumeTextDb } from './get-resume-text';

const extract = vi.hoisted(() => vi.fn(async (_content: string, _filename: string) => 'extracted text'));
vi.mock('../llm/extract-resume-text', () => ({ extractResumeText: extract }));

const { getResumeText, textOfResume } = await import('./get-resume-text');

function fakeDb(row: { id: string; filename: string; textContent: string | null } | null) {
    return {
        resume: {
            findFirst: vi.fn(async () => row),
            findUniqueOrThrow: vi.fn(async () => ({ content: 'YmFzZTY0' })),
            update: vi.fn(async () => ({})),
        },
    } satisfies ResumeTextDb;
}

describe('getResumeText', () => {
    beforeEach(() => vi.clearAllMocks());

    it('returns stored text without loading the file or parsing it', async () => {
        const db = fakeDb({ id: 'r1', filename: 'resume.pdf', textContent: 'stored text' });
        await expect(getResumeText('u1', db)).resolves.toBe('stored text');
        expect(db.resume.findUniqueOrThrow).not.toHaveBeenCalled();
        expect(extract).not.toHaveBeenCalled();
    });

    it('extracts and saves the text the first time for an older resume', async () => {
        const db = fakeDb({ id: 'r1', filename: 'resume.pdf', textContent: null });
        await expect(getResumeText('u1', db)).resolves.toBe('extracted text');
        expect(extract).toHaveBeenCalledWith('YmFzZTY0', 'resume.pdf');
        expect(db.resume.update).toHaveBeenCalledWith({ where: { id: 'r1' }, data: { textContent: 'extracted text' } });
    });

    it('throws when the user has no base resume', async () => {
        await expect(getResumeText('u1', fakeDb(null))).rejects.toThrow(/No base resume/);
    });
});

describe('textOfResume', () => {
    it('does not save anything when extraction fails', async () => {
        extract.mockRejectedValueOnce(new Error('No text found in the PDF'));
        const db = fakeDb(null);
        await expect(textOfResume({ id: 'r1', filename: 'scan.pdf', textContent: null }, db)).rejects.toThrow(/No text found/);
        expect(db.resume.update).not.toHaveBeenCalled();
    });
});
