import type { Resume } from '@prisma/client';
import { db as defaultDb } from '../db/db';
import { extractResumeText } from '../llm/extract-resume-text';

export interface ResumeTextDb {
    resume: {
        findFirst(args: {
            where: { userId: string; isBase: true };
            select: { id: true; filename: true; textContent: true };
        }): Promise<Pick<Resume, 'id' | 'filename' | 'textContent'> | null>;
        findUniqueOrThrow(args: { where: { id: string }; select: { content: true } }): Promise<Pick<Resume, 'content'>>;
        update(args: { where: { id: string }; data: { textContent: string } }): Promise<unknown>;
    };
}

/**
 * A resume's plain text: the stored textContent when present, otherwise extracted from
 * the file now and saved, so each resume is parsed at most once. Only the (large)
 * base64 file content is fetched when extraction is actually needed.
 */
export async function textOfResume(
    resume: Pick<Resume, 'id' | 'filename' | 'textContent'>,
    db: ResumeTextDb = defaultDb as unknown as ResumeTextDb
): Promise<string> {
    if (resume.textContent) return resume.textContent;

    const { content } = await db.resume.findUniqueOrThrow({ where: { id: resume.id }, select: { content: true } });
    const text = await extractResumeText(content, resume.filename);
    await db.resume.update({ where: { id: resume.id }, data: { textContent: text } });
    return text;
}

/** Pulls the user's base resume's plain text, for use as LLM scoring context. */
export async function getResumeText(
    userId: string,
    db: ResumeTextDb = defaultDb as unknown as ResumeTextDb
): Promise<string> {
    const resume = await db.resume.findFirst({
        where: { userId, isBase: true },
        select: { id: true, filename: true, textContent: true },
    });
    if (!resume) {
        throw new Error('No base resume found for this user. Upload a resume first (via /resumes) before running scoring.');
    }
    return textOfResume(resume, db);
}
