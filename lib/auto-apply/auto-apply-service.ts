import puppeteer, { Browser, Page } from 'puppeteer';
import { db } from '@/lib/db/db';
import fs from 'fs';
import path from 'path';
import os from 'os';

// Run with a visible browser locally so you can watch/debug what's happening.
// Set PUPPETEER_HEADLESS=true in .env to go headless again.
const HEADLESS = process.env.PUPPETEER_HEADLESS === 'true';

export class AutoApplyService {
    async apply(applicationId: string) {
        console.log(`[AutoApply] Starting for application: ${applicationId} (headless=${HEADLESS})`);

        // @ts-ignore
        const application = await db.application.findUnique({
            // @ts-ignore
            where: { id: applicationId },
            // @ts-ignore
            include: { job: true, user: { include: { userProfile: true } } }
        });

        // @ts-ignore
        if (!application || !application.user.userProfile) {
            throw new Error('Application or User Profile not found. Fill out your profile first.');
        }

        // @ts-ignore
        const profile = application.user.userProfile;

        // Get tailored resume, fall back to base resume
        const tailoredResume = await db.tailoredResume.findFirst({
            // @ts-ignore
            where: { userId: application.userId, jobId: application.jobId }
        });

        let resumeContent: string;
        let resumeFilename: string;

        if (tailoredResume) {
            resumeContent = tailoredResume.content;
            resumeFilename = `tailored_resume_${application.job.company.replace(/[^a-z0-9]/gi, '_')}.pdf`;
        } else {
            const baseResume = await db.resume.findFirst({
                where: { userId: application.userId, isBase: true }
            });
            if (!baseResume) throw new Error('No resume found. Upload a resume in your profile first.');
            resumeContent = baseResume.content;
            resumeFilename = baseResume.filename;
        }

        // Write resume to a temp file for Puppeteer file upload
        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-apply-'));
        const resumePath = path.join(tempDir, resumeFilename);
        fs.writeFileSync(resumePath, Buffer.from(resumeContent, 'base64'));

        const browser: Browser = await puppeteer.launch({
            headless: HEADLESS,
            args: ['--no-sandbox', '--disable-setuid-sandbox'],
            defaultViewport: { width: 1280, height: 900 },
        });

        const page = await browser.newPage();
        // Mimic a real browser so bot-detection is less likely to trigger
        await page.setUserAgent(
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
        );

        try {
            const url = application.job.applyUrl.toLowerCase();
            console.log(`[AutoApply] Navigating to: ${application.job.applyUrl}`);
            await page.goto(application.job.applyUrl, { waitUntil: 'networkidle2', timeout: 30000 });

            if (url.includes('boards.greenhouse.io') || url.includes('job-boards.greenhouse.io')) {
                await this.fillGreenhouse(page, profile, resumePath);
            } else if (url.includes('jobs.lever.co')) {
                await this.fillLever(page, profile, resumePath);
            } else if (url.includes('jobs.ashbyhq.com') || url.includes('ashbyhq.com')) {
                await this.fillAshby(page, profile, resumePath);
            } else if (url.includes('/demo-board/apply')) {
                await this.fillDemo(page, profile, resumePath);
            } else {
                throw new Error(`Unsupported job board: ${application.job.applyUrl}. Supported: Greenhouse, Lever, Ashby.`);
            }

            console.log(`[AutoApply] Successfully submitted for ${application.job.company}`);

            await db.application.update({
                where: { id: applicationId },
                data: { status: 'SUBMITTED', submittedAt: new Date() }
            });

            return { success: true };

        } catch (error) {
            console.error('[AutoApply] Error:', error);

            // Take a screenshot on failure so you can debug
            try {
                const screenshotPath = path.join(tempDir, 'error-screenshot.png');
                await page.screenshot({ path: screenshotPath, fullPage: true });
                console.log(`[AutoApply] Error screenshot saved to: ${screenshotPath}`);
            } catch {
                // ignore screenshot errors
            }

            await db.application.update({
                where: { id: applicationId },
                data: { status: 'FAILED', errorMessage: (error as Error).message }
            });
            throw error;
        } finally {
            await browser.close();
            try {
                fs.unlinkSync(resumePath);
                fs.rmdirSync(tempDir);
            } catch {
                // ignore cleanup errors
            }
        }
    }

    // ── Greenhouse ────────────────────────────────────────────────────────────
    private async fillGreenhouse(page: Page, profile: any, resumePath: string) {
        console.log('[AutoApply] Filling Greenhouse form...');

        await this.typeIfExists(page, '#first_name', profile.firstName || '');
        await this.typeIfExists(page, '#last_name', profile.lastName || '');
        await this.typeIfExists(page, '#email', profile.email || '');
        await this.typeIfExists(page, '#phone', profile.phone || '');

        // Resume upload — Greenhouse uses a file chooser dialog
        const attachBtn = await page.$('[data-source="attach"], .attach-button, input[type="file"]');
        if (attachBtn) {
            const tagName = await attachBtn.evaluate(el => el.tagName.toLowerCase());
            if (tagName === 'input') {
                // Direct file input
                await (attachBtn as any).uploadFile(resumePath);
            } else {
                // Button that opens a file chooser
                const [fileChooser] = await Promise.all([
                    page.waitForFileChooser({ timeout: 5000 }),
                    attachBtn.click(),
                ]);
                await fileChooser.accept([resumePath]);
            }
        }

        // Optional social links
        await this.typeIfExists(page, 'input[name*="github"], input[id*="github"]', profile.github || '');
        await this.typeIfExists(page, 'input[name*="linkedin"], input[id*="linkedin"]', profile.linkedin || '');
        await this.typeIfExists(page, 'input[name*="website"], input[id*="portfolio"]', profile.portfolio || '');

        // Work authorization dropdowns (Greenhouse uses custom selects)
        await this.selectDropdownByLabel(page, /authorized|work authorization/i, this.mapWorkAuth(profile.workAuthorization));
        await this.selectDropdownByLabel(page, /sponsorship/i, profile.requireSponsorship === 'Yes' ? 'Yes' : 'No');

        // Experience/cover letter textarea
        const appData = profile.applicationData ? JSON.parse(profile.applicationData) : {};
        await this.typeIfExists(page, 'textarea[name*="experience"], textarea[id*="cover"]', appData.experienceSummary || '');

        // Submit
        await page.click('#submit_app, button[type="submit"]');
        await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(() => {
            console.warn('[AutoApply] No navigation after submit — form may use AJAX');
        });
    }

    // ── Lever ─────────────────────────────────────────────────────────────────
    private async fillLever(page: Page, profile: any, resumePath: string) {
        console.log('[AutoApply] Filling Lever form...');

        // Upload resume first (Lever auto-parses name/email from it)
        const fileInput = await page.$('input[type="file"]');
        if (fileInput) await (fileInput as any).uploadFile(resumePath);

        // Wait briefly for auto-parse
        await this.sleep(2000);

        // Fill/overwrite fields with profile data
        await this.typeIfExists(page, 'input[name="name"], input[name="full_name"]', `${profile.firstName} ${profile.lastName}`.trim(), true);
        await this.typeIfExists(page, 'input[name="email"]', profile.email || '', true);
        await this.typeIfExists(page, 'input[name="phone"]', profile.phone || '', true);
        await this.typeIfExists(page, 'input[name="org"]', profile.university || '');
        await this.typeIfExists(page, 'input[name="urls[LinkedIn]"]', profile.linkedin || '');
        await this.typeIfExists(page, 'input[name="urls[GitHub]"]', profile.github || '');
        await this.typeIfExists(page, 'input[name="urls[Portfolio]"], input[name="urls[Other]"]', profile.portfolio || '');

        // Cover letter / additional info
        const appData = profile.applicationData ? JSON.parse(profile.applicationData) : {};
        await this.typeIfExists(page, 'textarea[name="comments"]', appData.experienceSummary || '');

        // EEO / work authorization selects
        await this.selectDropdownByLabel(page, /authorized|work authorization/i, this.mapWorkAuth(profile.workAuthorization));
        await this.selectDropdownByLabel(page, /sponsorship/i, profile.requireSponsorship === 'Yes' ? 'Yes' : 'No');

        await page.click('#btn-submit, #post-application-form-button, button[type="submit"]');
        await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(() => {
            console.warn('[AutoApply] No navigation after submit — form may use AJAX');
        });
    }

    // ── Ashby ─────────────────────────────────────────────────────────────────
    private async fillAshby(page: Page, profile: any, resumePath: string) {
        console.log('[AutoApply] Filling Ashby form...');

        // Ashby renders a multi-step React form
        await this.typeIfExists(page, 'input[name="name"], input[placeholder*="name" i]', `${profile.firstName} ${profile.lastName}`.trim());
        await this.typeIfExists(page, 'input[name="email"], input[placeholder*="email" i]', profile.email || '');
        await this.typeIfExists(page, 'input[name="phone"], input[placeholder*="phone" i]', profile.phone || '');

        // Resume upload via file input
        const fileInput = await page.$('input[type="file"]');
        if (fileInput) await (fileInput as any).uploadFile(resumePath);

        await this.typeIfExists(page, 'input[name="linkedIn"], input[placeholder*="linkedin" i]', profile.linkedin || '');
        await this.typeIfExists(page, 'input[name="github"], input[placeholder*="github" i]', profile.github || '');
        await this.typeIfExists(page, 'input[name="website"], input[placeholder*="website" i], input[placeholder*="portfolio" i]', profile.portfolio || '');

        // University / graduation
        await this.typeIfExists(page, 'input[name="school"], input[placeholder*="school" i], input[placeholder*="university" i]', profile.university || '');
        await this.typeIfExists(page, 'input[name="graduationYear"], input[placeholder*="graduation" i]', profile.graduationYear || '');

        // Work authorization
        await this.selectDropdownByLabel(page, /authorized|work authorization/i, this.mapWorkAuth(profile.workAuthorization));
        await this.selectDropdownByLabel(page, /sponsorship/i, profile.requireSponsorship === 'Yes' ? 'Yes' : 'No');

        // Additional info
        const appData = profile.applicationData ? JSON.parse(profile.applicationData) : {};
        await this.typeIfExists(page, 'textarea', appData.experienceSummary || '');

        // Ashby uses a "Submit Application" button
        await page.click('button[type="submit"], button[data-variant="primary"]');
        await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(() => {
            console.warn('[AutoApply] No navigation after submit — form may use AJAX');
        });
    }

    // ── Demo board ────────────────────────────────────────────────────────────
    private async fillDemo(page: Page, profile: any, resumePath: string) {
        await this.typeIfExists(page, '#first_name', profile.firstName || '');
        await this.typeIfExists(page, '#last_name', profile.lastName || '');
        await this.typeIfExists(page, '#email', profile.email || '');
        await this.typeIfExists(page, '#phone', profile.phone || '');
        await this.typeIfExists(page, '#linkedin', profile.linkedin || '');
        await this.typeIfExists(page, '#portfolio', profile.portfolio || '');

        const appData = profile.applicationData ? JSON.parse(profile.applicationData) : {};
        await this.typeIfExists(page, '#summary', appData.experienceSummary || '');

        const fileInput = await page.$('#resume_upload');
        if (fileInput) await (fileInput as any).uploadFile(resumePath);

        await page.click('button[type="submit"]');
        await page.waitForSelector('.text-green-600', { timeout: 10000 });
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /**
     * Types into an element if it exists. If `clear` is true, clears the field first
     * (useful when Lever auto-fills from resume parse).
     */
    private async typeIfExists(page: Page, selector: string, text: string, clear = false) {
        if (!text) return;
        try {
            const el = await page.$(selector);
            if (!el) return;
            if (clear) {
                await el.click({ clickCount: 3 }); // select all
                await el.press('Backspace');
            }
            await el.type(text, { delay: 30 });
        } catch {
            // element not found or not interactable — skip
        }
    }

    /**
     * Finds a <select> or custom dropdown whose nearest label text matches `labelPattern`
     * and picks the option whose text contains `value`.
     */
    private async selectDropdownByLabel(page: Page, labelPattern: RegExp, value: string) {
        if (!value) return;
        try {
            await page.evaluate((pattern: string, val: string) => {
                const re = new RegExp(pattern, 'i');
                // Try native <select> elements
                const selects = Array.from(document.querySelectorAll('select'));
                for (const select of selects) {
                    const label = select.closest('label')?.textContent
                        ?? document.querySelector(`label[for="${select.id}"]`)?.textContent
                        ?? select.closest('.field, .form-group, [class*="question"]')?.querySelector('label, legend, .label')?.textContent
                        ?? '';
                    if (re.test(label)) {
                        const option = Array.from(select.options).find(o => o.text.toLowerCase().includes(val.toLowerCase()));
                        if (option) {
                            select.value = option.value;
                            select.dispatchEvent(new Event('change', { bubbles: true }));
                        }
                        return;
                    }
                }
            }, labelPattern.source, value);
        } catch {
            // ignore
        }
    }

    /** Maps our stored work auth value to common form option text */
    private mapWorkAuth(workAuth: string | null): string {
        if (!workAuth) return '';
        if (workAuth.includes('Citizen')) return 'Yes';
        if (workAuth.includes('Permanent Resident') || workAuth.includes('Green Card')) return 'Yes';
        if (workAuth.includes('OPT') || workAuth.includes('CPT')) return 'Yes';
        return 'No';
    }

    private sleep(ms: number) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}
