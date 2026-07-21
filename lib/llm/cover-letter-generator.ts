import { db } from '@/lib/db/db';
import { getLLMClient } from './llm-client';
import PROMPTS from './prompts';

export class CoverLetterGenerator {
    async generate(userId: string, jobId: string, baseResumeId: string): Promise<string | null> {
        try {
            const job = await db.job.findUnique({ where: { id: jobId }, include: { company: true } });
            const resume = await db.resume.findUnique({ where: { id: baseResumeId } });

            if (!job || !resume) throw new Error('Job or Resume not found');

            const resumeText = Buffer.from(resume.content, 'base64').toString('utf-8');

            const llm = getLLMClient();
            const jobDescription = job.descriptionText ?? job.descriptionHtml ?? '';
            const prompt = PROMPTS.COVER_LETTER.user(resumeText, jobDescription, job.company.name);
            const systemPrompt = PROMPTS.COVER_LETTER.system;

            const coverLetter = await llm.generate(prompt, systemPrompt);

            return coverLetter;
        } catch (error) {
            console.error('Cover letter generation failed:', error);
            return null;
        }
    }
}
