import { db } from '@/lib/db/db';
import { getLLMClient } from './llm-client';
import PROMPTS from './prompts';

export class ResumeTailor {
    async tailorResume(userId: string, jobId: string, baseResumeId: string) {
        console.log(`Starting resume tailoring for user ${userId}, job ${jobId}`);

        try {
            // 1. Fetch data
            const job = await db.job.findUnique({ where: { id: jobId } });
            const resume = await db.resume.findUnique({ where: { id: baseResumeId } });

            if (!job || !resume) {
                throw new Error('Job or Resume not found');
            }

            // 2. Decode resume content (assuming stored as simple text for the scope of this MVP)
            // In real world, we'd need to parse the base64 PDF/DOCX here.
            // For MVP, let's assume `content` text is available or we extracted it on upload.
            // I'll add a helper method to extract text from base64 later.
            const resumeText = Buffer.from(resume.content, 'base64').toString('utf-8');
            // ^ This assumes we stored TEXT in content for now.

            // 3. Call LLM
            const llm = getLLMClient();
            const prompt = PROMPTS.RESUME_TAILORING.user(resumeText, job.description);
            const systemPrompt = PROMPTS.RESUME_TAILORING.system;

            const response = await llm.generate(prompt, systemPrompt);

            // 4. Parse JSON response
            let result;
            try {
                // Find JSON in response (handle potential markdown blocks)
                const jsonMatch = response.match(/\{[\s\S]*\}/);
                if (jsonMatch) {
                    result = JSON.parse(jsonMatch[0]);
                } else {
                    result = JSON.parse(response);
                }
            } catch (e) {
                console.error('Failed to parse LLM response:', e);
                // Fallback or retry logic
                return;
            }

            // 5. Store result
            await db.tailoredResume.create({
                data: {
                    userId,
                    jobId,
                    resumeId: baseResumeId,
                    content: result.tailoredResume,
                    changes: JSON.stringify(result.changes),
                    // fitScore: result.score // If we asked for score
                },
            });

            console.log(`Resume tailored successfully for job ${jobId}`);

        } catch (error) {
            console.error('Resume tailoring failed:', error);
        }
    }
}
