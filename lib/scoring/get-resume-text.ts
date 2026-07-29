import { db } from '../db/db';
import { extractResumeText } from '../llm/extract-resume-text';

/** Pulls the user's base resume and extracts its plain text, for use as LLM scoring context. */
export async function getResumeText(userId: string): Promise<string> {
    const resume = await db.resume.findFirst({ where: { userId, isBase: true } });
    if (!resume) {
        throw new Error('No base resume found for this user. Upload a resume first (via /resumes) before running scoring.');
    }
    return extractResumeText(resume.content, resume.filename);
}
