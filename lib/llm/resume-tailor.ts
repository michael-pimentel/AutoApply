import { db } from '@/lib/db/db';
import { getLLMClient } from './llm-client';
import PROMPTS from './prompts';
// @ts-ignore - pdf-parse is a CommonJS module
import pdf from 'pdf-parse';
import mammoth from 'mammoth';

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

            // 2. Decode resume content
            const buffer = Buffer.from(resume.content, 'base64');
            let resumeText = '';

            try {
                if (resume.filename.toLowerCase().endsWith('.pdf')) {
                    const data = await pdf(buffer);
                    resumeText = data.text;
                } else if (resume.filename.toLowerCase().match(/\.(docx|doc)$/)) {
                    const result = await mammoth.extractRawText({ buffer });
                    resumeText = result.value;
                } else {
                    // Fallback for txt or other formats (though we only allow pdf/docx in upload)
                    resumeText = buffer.toString('utf-8');
                }
            } catch (parseError) {
                console.error('Error parsing resume file:', parseError);
                throw new Error('Failed to parse resume content');
            }

            if (!resumeText.trim()) {
                throw new Error('Resume content is empty after parsing');
            }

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

            // 6. Update Application status to PENDING_APPROVAL (it was DRAFT)
            await db.application.update({
                where: {
                    userId_jobId: {
                        userId,
                        jobId
                    }
                },
                data: {
                    status: 'PENDING_APPROVAL'
                }
            });

            console.log(`Resume tailored successfully for job ${jobId}`);

        } catch (error) {
            console.error('Resume tailoring failed:', error);
            // Optionally update application to FAILED state
            await db.application.updateMany({
                where: { userId, jobId },
                data: { status: 'FAILED', errorMessage: (error as Error).message }
            });
        }
    }
}
