import puppeteer from 'puppeteer';
import { db } from '@/lib/db/db';
import fs from 'fs';
import path from 'path';
import os from 'os';

export class AutoApplyService {
    async apply(applicationId: string) {
        console.log(`Starting Auto-Apply for application: ${applicationId}`);

        // @ts-ignore
        const application = await db.application.findUnique({
            // @ts-ignore
            where: { id: applicationId },
            // @ts-ignore
            include: { job: true, user: { include: { userProfile: true } } }
        });

        // @ts-ignore
        if (!application || !application.user.userProfile) {
            throw new Error('Application or User Profile not found');
        }

        // @ts-ignore
        const profile = application.user.userProfile;
        const tailoredResume = await db.tailoredResume.findFirst({
            // @ts-ignore
            where: { userId: application.userId, jobId: application.jobId }
        });

        // Use tailored resume if available, otherwise base resume
        let resumeContent: string;
        let resumeFilename: string;

        if (tailoredResume) {
            resumeContent = tailoredResume.content;
            resumeFilename = `tailored_resume_${application.job.company}.pdf`; // MVP assumes PDF or text
        } else {
            const baseResume = await db.resume.findFirst({
                where: { userId: application.userId, isBase: true }
            });
            if (!baseResume) throw new Error('No resume found to apply with');
            resumeContent = baseResume.content;
            resumeFilename = baseResume.filename;
        }

        // Write resume to temp file for upload
        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-apply-'));
        const resumePath = path.join(tempDir, resumeFilename);

        // Handle base64 content
        const buffer = Buffer.from(resumeContent, 'base64');
        fs.writeFileSync(resumePath, buffer);

        const browser = await puppeteer.launch({
            headless: true, // Set to false for local debugging if env allows
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });

        const page = await browser.newPage();

        try {
            await page.goto(application.job.applyUrl, { waitUntil: 'networkidle2' });

            // Detect Platform
            const url = application.job.applyUrl.toLowerCase();

            if (url.includes('boards.greenhouse.io')) {
                await this.fillGreenhouse(page, profile, resumePath);
            } else if (url.includes('jobs.lever.co')) {
                await this.fillLever(page, profile, resumePath);
            } else if (url.includes('/demo-board/apply')) {
                await this.fillDemo(page, profile, resumePath);
            } else {
                throw new Error('Unsupported job board platform');
            }

            console.log(`Successfully submitted application for ${application.job.company}`);

            // Update application status
            await db.application.update({
                where: { id: applicationId },
                data: { status: 'SUBMITTED', submittedAt: new Date() }
            });

            return { success: true };

        } catch (error) {
            console.error('Auto-Apply error:', error);
            await db.application.update({
                where: { id: applicationId },
                data: { status: 'FAILED', errorMessage: (error as Error).message }
            });
            throw error;
        } finally {
            await browser.close();
            // Cleanup temp file
            try {
                fs.unlinkSync(resumePath);
                fs.rmdirSync(tempDir);
            } catch (cleanupError) {
                console.warn('Failed to cleanup temp resume file:', cleanupError);
            }
        }
    }

    private async fillGreenhouse(page: any, profile: any, resumePath: string) {
        await page.type('#first_name', profile.firstName || '');
        await page.type('#last_name', profile.lastName || '');
        await page.type('#email', profile.email || '');
        await page.type('#phone', profile.phone || '');

        const appData = profile.applicationData ? JSON.parse(profile.applicationData) : {};

        // Resume upload
        const [fileChooser] = await Promise.all([
            page.waitForFileChooser(),
            page.click('[data-source="attach"]')
        ]);
        await fileChooser.accept([resumePath]);

        // Optional fields (GitHub, LinkedIn)
        const githubField = await page.$('input[name*="github"], input[id*="github"]');
        if (githubField) await githubField.type(profile.github || '');

        const linkedinField = await page.$('input[name*="linkedin"], input[id*="linkedin"]');
        if (linkedinField) await linkedinField.type(profile.linkedin || '');

        // Use application data for common custom fields if they exist
        const experienceField = await page.$('textarea[name*="experience"], textarea[id*="experience"]');
        if (experienceField && appData.experienceSummary) {
            await experienceField.type(appData.experienceSummary);
        }

        // Click Submit
        await page.click('#submit_app');
        await page.waitForNavigation({ waitUntil: 'networkidle2' });
    }

    private async fillLever(page: any, profile: any, resumePath: string) {
        // Lever usually starts with a resume upload that auto-fills fields
        const fileInput = await page.$('input[type="file"]');
        if (fileInput) await fileInput.uploadFile(resumePath);

        // Wait for auto-fill or just type anyway
        await page.waitForTimeout(2000);

        await page.type('input[name="full_name"]', `${profile.firstName} ${profile.lastName}`.trim());
        await page.type('input[name="email"]', profile.email || '');
        await page.type('input[name="phone"]', profile.phone || '');

        const appData = profile.applicationData ? JSON.parse(profile.applicationData) : {};

        const linkedinField = await page.$('input[name="urls[LinkedIn]"]');
        if (linkedinField) await linkedinField.type(profile.linkedin || '');

        const githubField = await page.$('input[name="urls[GitHub]"]');
        if (githubField) await githubField.type(profile.github || '');

        const commentField = await page.$('textarea[name="comments"]');
        if (commentField && appData.experienceSummary) {
            await commentField.type(appData.experienceSummary);
        }

        // Click Submit
        await page.click('#post-application-form-button');
        await page.waitForNavigation({ waitUntil: 'networkidle2' });
    }

    private async fillDemo(page: any, profile: any, resumePath: string) {
        await page.type('#first_name', profile.firstName || '');
        await page.type('#last_name', profile.lastName || '');
        await page.type('#email', profile.email || '');
        await page.type('#phone', profile.phone || '');
        await page.type('#linkedin', profile.linkedin || '');
        await page.type('#portfolio', profile.portfolio || '');

        const appData = profile.applicationData ? JSON.parse(profile.applicationData) : {};

        // Demo board might have a "summary" field
        const summaryField = await page.$('#summary');
        if (summaryField && appData.experienceSummary) {
            await summaryField.type(appData.experienceSummary);
        }

        const fileInput = await page.$('#resume_upload');
        if (fileInput) await fileInput.uploadFile(resumePath);

        await page.click('button[type="submit"]');
        await page.waitForSelector('.text-green-600'); // Check for success text
    }
}
