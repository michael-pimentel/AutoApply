import puppeteer, { Browser, Page } from 'puppeteer';
import { db } from '@/lib/db/db';
import fs from 'fs';
import path from 'path';
import os from 'os';
import Groq from 'groq-sdk';

interface FormQuestion {
    type: 'text' | 'textarea' | 'select' | 'radio';
    label: string;
    options: string[];
    selector: string;
}

// Run with a visible browser locally so you can watch/debug what's happening.
// Set PUPPETEER_HEADLESS=true in .env to go headless again.
const HEADLESS = process.env.PUPPETEER_HEADLESS === 'true';

const ensureHttps = (url: string) => url && !url.startsWith('http') ? `https://${url}` : url;

export class AutoApplyService {
    private manualReview: boolean;

    constructor({ manualReview = false } = {}) {
        this.manualReview = manualReview;
    }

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

            if (url.includes('greenhouse.io')) {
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

        await this.answerCustomQuestions(page, profile, ['first_name', 'last_name', 'email', 'phone', 'github', 'linkedin', 'website']);
        await this.submitOrPause(page, 'greenhouse', '#submit_app, button[type="submit"]', /submit application|submit/i);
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

        await this.answerCustomQuestions(page, profile, ['name', 'email', 'phone', 'org', 'linkedin', 'github', 'portfolio', 'comments']);
        await this.submitOrPause(page, 'lever', '#btn-submit, #post-application-form-button, button[type="submit"], button[data-qa="btn-submit"]', /submit/i);
    }

    // ── Ashby ─────────────────────────────────────────────────────────────────
    private async fillAshby(page: Page, profile: any, resumePath: string) {
        console.log('[AutoApply] Filling Ashby form (multi-step)...');
        const knownFields = ['name', 'email', 'phone', 'linkedIn', 'github', 'website', 'school', 'graduationYear'];
        const maxSteps = 8;

        for (let step = 0; step < maxSteps; step++) {
            await this.sleep(1500);

            // Fill any visible standard fields on this page
            await this.typeIfExists(page, 'input[name="name"], input[placeholder*="name" i]', `${profile.firstName} ${profile.lastName}`.trim());
            await this.typeIfExists(page, 'input[name="email"], input[placeholder*="email" i]', profile.email || '');
            await this.typeIfExists(page, 'input[name="phone"], input[placeholder*="phone" i]', profile.phone || '');
            await this.typeIfExists(page, 'input[name="linkedIn"], input[placeholder*="linkedin" i]', profile.linkedin || '');
            await this.typeIfExists(page, 'input[name="github"], input[placeholder*="github" i]', profile.github || '');
            await this.typeIfExists(page, 'input[name="website"], input[placeholder*="website" i], input[placeholder*="portfolio" i]', profile.portfolio || '');
            await this.typeIfExists(page, 'input[name="school"], input[placeholder*="school" i], input[placeholder*="university" i]', profile.university || '');
            await this.typeIfExists(page, 'input[name="graduationYear"], input[placeholder*="graduation" i]', profile.graduationYear || '');
            await this.selectDropdownByLabel(page, /authorized|work authorization/i, this.mapWorkAuth(profile.workAuthorization));
            await this.selectDropdownByLabel(page, /sponsorship/i, profile.requireSponsorship === 'Yes' ? 'Yes' : 'No');

            // Upload resume if file input present
            const fileInput = await page.$('input[type="file"]');
            if (fileInput) await (fileInput as any).uploadFile(resumePath).catch(() => {});

            // Answer any custom questions on this page
            await this.answerCustomQuestions(page, profile, knownFields);

            // Check what action button is available
            const buttonState = await page.evaluate(() => {
                const btns = [...document.querySelectorAll('button')];
                const submit = btns.find(b => /submit application/i.test(b.textContent || ''));
                const next = btns.find(b => /continue|next/i.test(b.textContent || '') && !b.disabled);
                return { hasSubmit: !!submit, hasNext: !!next };
            });

            if (buttonState.hasSubmit) {
                console.log(`[AutoApply] Ashby step ${step + 1}: submitting`);
                await this.submitOrPause(page, 'ashby', '', /submit application/i);
                return;
            } else if (buttonState.hasNext) {
                console.log(`[AutoApply] Ashby step ${step + 1}: clicking Continue/Next`);
                await this.jsClick(page, '', /^(continue|next)$/i);
            } else {
                throw new Error(`Ashby: no Continue or Submit button found on step ${step + 1}`);
            }
        }
        throw new Error('Ashby: exceeded max steps without reaching Submit');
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

    /** In review mode: highlight submit button, print instructions, then poll up to 2 min for the user to submit.
     *  In auto mode: click submit automatically, then verify. */
    private async submitOrPause(page: Page, board: 'greenhouse' | 'lever' | 'ashby', selector: string, textFallback?: RegExp) {
        if (this.manualReview) {
            await this.highlightSubmitButton(page);
            console.log(`\n[REVIEW] Form filled — the Submit button is highlighted in red.`);
            console.log(`         Click it in the browser. You have 2 minutes before this job is skipped.\n`);
            const confirmed = await this.pollForConfirmation(page, board, 120_000);
            if (!confirmed) throw new Error('USER_SKIPPED');
            console.log(`[AutoApply] Confirmed submission on ${board}`);
        } else {
            await this.jsClick(page, selector, textFallback);
            await this.verifySuccess(page, board);
        }
    }

    /** Polls every second for up to `timeoutMs` waiting for a confirmation page after user manually submits. */
    private async pollForConfirmation(page: Page, board: 'greenhouse' | 'lever' | 'ashby', timeoutMs: number): Promise<boolean> {
        const deadline = Date.now() + timeoutMs;
        const warnings = new Set([60, 30, 10]);
        while (Date.now() < deadline) {
            const secsLeft = Math.round((deadline - Date.now()) / 1000);
            if (warnings.has(secsLeft)) {
                warnings.delete(secsLeft);
                process.stdout.write(`\r[REVIEW] Waiting for submission... ${secsLeft}s left  `);
            }
            const confirmed = await page.evaluate((b: string) => {
                const text = document.body.innerText.toLowerCase();
                if (b === 'greenhouse') return text.includes('application has been submitted') || text.includes('thank you for applying') || window.location.href.includes('confirmation');
                if (b === 'lever') return (text.includes('thank') && text.includes('applied')) || text.includes('application submitted') || window.location.href.includes('thanks');
                if (b === 'ashby') return text.includes('application submitted') || text.includes('thank you') || text.includes("you've applied") || text.includes('successfully submitted');
                return false;
            }, board).catch(() => false);
            if (confirmed) return true;
            await this.sleep(1000);
        }
        console.log(`\n[REVIEW] Timed out waiting for submission — skipping this job.`);
        return false;
    }

    private async highlightSubmitButton(page: Page): Promise<void> {
        await page.evaluate(() => {
            const allBtns = [...document.querySelectorAll('button, input[type="submit"]')] as HTMLElement[];
            const targets = allBtns.filter(el => {
                const text = (el.textContent || (el as HTMLInputElement).value || '').toLowerCase();
                return text.includes('submit') || text.includes('apply');
            });
            const fallback = [...document.querySelectorAll('button[type="submit"], #submit_app, #btn-submit')] as HTMLElement[];
            const toHighlight = targets.length ? targets : fallback;
            toHighlight.forEach(el => {
                el.style.cssText += '; outline: 4px solid #ff4444 !important; box-shadow: 0 0 20px #ff4444 !important; background-color: #fff0f0 !important;';
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            });
        }).catch(() => {});
    }

    /** Waits for a success indicator after submit. Throws if none found — prevents false SUBMITTED status. */
    private async verifySuccess(page: Page, board: 'greenhouse' | 'lever' | 'ashby') {
        // Wait a moment for the page to react
        await this.sleep(3000);

        const confirmed = await page.evaluate((b: string) => {
            const text = document.body.innerText.toLowerCase();
            if (b === 'greenhouse') {
                return text.includes('application has been submitted') ||
                    text.includes('thank you for applying') ||
                    text.includes('your application was submitted') ||
                    window.location.href.includes('confirmation');
            }
            if (b === 'lever') {
                return text.includes('thank') && text.includes('applied') ||
                    text.includes('application submitted') ||
                    text.includes('thank you for your interest') ||
                    window.location.href.includes('thanks') ||
                    window.location.href.includes('confirmation');
            }
            if (b === 'ashby') {
                return text.includes('application submitted') ||
                    text.includes('thank you') ||
                    text.includes("you've applied") ||
                    text.includes('successfully submitted');
            }
            return false;
        }, board);

        if (!confirmed) {
            // Take screenshot to debug
            const screenshotPath = `C:\\Users\\mpimm\\coding_stuff\\AutoApply\\logs\\submit-fail-${board}-${Date.now()}.png`;
            await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => {});
            throw new Error(`${board}: no confirmation detected after submit — form may have failed validation. Screenshot: ${screenshotPath}`);
        }
        console.log(`[AutoApply] Confirmed submission on ${board}`);
    }

    /** Click a button by CSS selector or by matching button text — uses JS click to bypass viewport/visibility checks */
    private async jsClick(page: Page, selector: string, textFallback?: RegExp) {
        const clicked = await page.evaluate((sel: string, pattern: string | null) => {
            const el = document.querySelector(sel) as HTMLElement | null;
            if (el) { el.click(); return true; }
            if (pattern) {
                const re = new RegExp(pattern, 'i');
                const btn = [...document.querySelectorAll('button')].find(b => re.test(b.textContent || '')) as HTMLElement | null;
                if (btn) { btn.click(); return true; }
            }
            return false;
        }, selector, textFallback?.source ?? null);
        if (!clicked) throw new Error(`Submit button not found (tried: ${selector})`);
    }

    // ── Smart form-answering system ───────────────────────────────────────────

    /** Scans all unanswered form fields (text, radio, select) and returns structured questions. */
    private async extractAllFormQuestions(page: Page): Promise<FormQuestion[]> {
        return page.evaluate(() => {
            const stamp = Date.now();
            const q: any[] = [];

            const getLabel = (el: Element): string => {
                const id = (el as HTMLInputElement).id;
                return (
                    el.closest('label')?.textContent?.trim() ||
                    (id ? document.querySelector(`label[for="${id}"]`)?.textContent?.trim() : '') ||
                    el.closest('[class*="field"],[class*="question"],[class*="form-group"],[class*="application"]')
                        ?.querySelector('label,legend,p,h3,h4,[class*="label"]')?.textContent?.trim() ||
                    (el as HTMLInputElement).placeholder ||
                    (el as HTMLInputElement).getAttribute('aria-label') || ''
                ).replace(/\s+/g, ' ').trim();
            };

            // Text / textarea
            document.querySelectorAll('input[type="text"],input[type="url"],input[type="number"],input[type="email"],textarea').forEach((el, i) => {
                const inp = el as HTMLInputElement | HTMLTextAreaElement;
                if (inp.value.trim() || (inp as any).disabled || (inp as any).readOnly) return;
                const label = getLabel(el);
                if (!label || label.length < 3) return;
                const uid = `qa-t-${stamp}-${i}`;
                inp.setAttribute('data-qa-id', uid);
                q.push({ type: el.tagName === 'TEXTAREA' ? 'textarea' : 'text', label, selector: `[data-qa-id="${uid}"]`, options: [] });
            });

            // Native <select>
            document.querySelectorAll('select').forEach((sel, i) => {
                if (sel.selectedIndex > 0) return;
                const label = getLabel(sel);
                if (!label) return;
                const options = Array.from(sel.options)
                    .map(o => o.text.trim())
                    .filter(t => t && !['select', 'select...', '--', 'please select'].includes(t.toLowerCase()));
                const uid = `qa-s-${stamp}-${i}`;
                sel.setAttribute('data-qa-id', uid);
                q.push({ type: 'select', label, selector: `[data-qa-id="${uid}"]`, options });
            });

            // Radio groups (fieldsets)
            document.querySelectorAll('fieldset').forEach((fs, i) => {
                const radios = Array.from(fs.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
                if (!radios.length || radios.some(r => r.checked)) return;
                const legend = (
                    fs.querySelector('legend')?.textContent?.trim() ||
                    fs.querySelector('[class*="label"],[class*="legend"],p')?.textContent?.trim() || ''
                ).replace(/\s+/g, ' ').trim();
                if (!legend) return;
                const options = radios.map(r => (
                    r.closest('label')?.textContent?.trim() ||
                    document.querySelector(`label[for="${r.id}"]`)?.textContent?.trim() ||
                    r.value || ''
                ).trim()).filter(Boolean);
                const uid = `qa-r-${stamp}-${i}`;
                fs.setAttribute('data-qa-id', uid);
                q.push({ type: 'radio', label: legend, selector: `[data-qa-id="${uid}"]`, options });
            });

            return q;
        }) as Promise<FormQuestion[]>;
    }

    /** Rule-based answer resolution. Returns answer string or null if unknown. */
    private resolveKnownAnswer(label: string, options: string[], profile: any): string | null {
        const appData: any = (() => { try { return JSON.parse(profile.applicationData || '{}'); } catch { return {}; } })();
        // Pick the closest matching option, or fall back to the value itself
        const pick = (val: string) => options.find(o => o.toLowerCase().includes(val.toLowerCase())) ?? val;

        // Work authorization
        if (/authorized to work|work authorization|eligible to work|legally authorized/i.test(label))
            return pick(this.mapWorkAuth(profile.workAuthorization) || 'Yes');
        // Sponsorship
        if (/sponsorship|visa sponsor|employment visa|require.*visa/i.test(label))
            return pick(profile.requireSponsorship === 'Yes' ? 'Yes' : 'No');
        // University
        if (/university|college|school|institution|currently attend/i.test(label))
            return profile.university || '';
        // Degree
        if (/degree|pursuing|field of study/i.test(label)) {
            const deg = 'Bachelor of Science in Computer Science';
            if (options.length) return options.find(o => /bachelor/i.test(o)) ?? options.find(o => /b\.?s\./i.test(o)) ?? deg;
            return deg;
        }
        // Major
        if (/^major$/i.test(label.trim()) || /your major|area of study/i.test(label))
            return profile.major || 'Computer Science';
        // Graduation date
        if (/graduation|expected.*grad|grad.*date|when.*graduat/i.test(label)) {
            const month = profile.graduationMonth || 'May';
            const year = profile.graduationYear || '2027';
            if (options.length) {
                return options.find(o => o.includes(year) && o.toLowerCase().includes(month.toLowerCase()))
                    ?? options.find(o => o.includes(year))
                    ?? `${month} ${year}`;
            }
            return `${month} ${year}`;
        }
        // GPA
        if (/\bgpa\b|grade point/i.test(label))
            return profile.gpa?.toString() || '3.5';
        // LinkedIn URL
        if (/linkedin/i.test(label))
            return ensureHttps(profile.linkedin || '');
        // GitHub URL
        if (/github/i.test(label))
            return ensureHttps(profile.github || '');
        // Portfolio / work links
        if (/portfolio|personal.*web|work.*link|share.*link/i.test(label))
            return [profile.github, profile.portfolio].filter(Boolean).map(ensureHttps).join('  ') || '';
        // Location
        if (/^location$/i.test(label.trim()) || /city.*state|where.*located|current.*location/i.test(label))
            return profile.location || 'San Francisco, CA';
        // State residency disqualifier (DE, HI, IA, KY, MS, NE, NM, SD, VT, WV, WY)
        if (/reside in.*state|residing in|currently live in.*state/i.test(label) && /\bDE\b|\bHI\b|\bIA\b|\bKY\b|\bMS\b|\bNE\b|\bNM\b|\bSD\b|\bVT\b|\bWV\b|\bWY\b/.test(label))
            return pick('No');
        // Tech hub proximity — "Yes" only if user's city appears directly in the question/options
        if (/tech hub|within.*miles.*hub|talent hub/i.test(label)) {
            const userCity = (profile.location || '').toLowerCase().split(',')[0].trim();
            const mentionedInForm = userCity && (label.toLowerCase().includes(userCity) || options.some(o => o.toLowerCase().includes(userCity)));
            return pick(mentionedInForm ? 'Yes' : 'No');
        }
        // Consent to data processing
        if (/consent.*process|processing.*data|privacy policy|consent.*recruit/i.test(label))
            return pick('I consent');
        // Agree to contact for future opportunities
        if (/agree.*contact|contact.*opportunit|future.*opportunit/i.test(label))
            return pick('I agree');
        // EEO – Gender
        if (/^gender$/i.test(label.trim()) || /gender.*identif/i.test(label))
            return options.find(o => /^male$/i.test(o.trim())) ?? 'Male';
        // EEO – Race / Ethnicity
        if (/race|ethnicity/i.test(label))
            return options.find(o => /decline/i.test(o)) ?? options.find(o => /not.*disclose/i.test(o)) ?? 'Decline to self-identify';
        // EEO – Veteran
        if (/veteran/i.test(label))
            return options.find(o => /not.*protected|i am not/i.test(o)) ?? options.find(o => /^no\b/i.test(o.trim())) ?? (options[0] || '');
        // EEO – Disability
        if (/disability|disabled/i.test(label))
            return options.find(o => /no.*disab|no,/i.test(o)) ?? options.find(o => /^no$/i.test(o.trim())) ?? (options[0] || '');
        // Relocate
        if (/willing.*reloc|open.*reloc|\brelocate\b/i.test(label))
            return pick('Yes');
        // Remote
        if (/remote.*work|work.*remote|open.*remote/i.test(label))
            return pick('Yes');
        // Current student
        if (/current.*student|are you.*student|still.*school|enrolled/i.test(label))
            return pick('Yes');
        // US citizen
        if (/us citizen|citizen.*united states/i.test(label))
            return pick(profile.workAuthorization?.includes('Citizen') ? 'Yes' : 'No');
        // Years of experience
        if (/years.*experience|experience.*years/i.test(label))
            return pick('0') || '1';
        // Start date
        if (/start date|available.*start|earliest.*start/i.test(label))
            return 'Summer 2025';
        // Cover letter / motivation
        if (/cover letter|why.*this.*company|why.*us\b|why.*interest|motivat/i.test(label))
            return appData.coverLetter || appData.experienceSummary || '';
        // Preferred first name
        if (/preferred.*name|preferred.*first/i.test(label))
            return profile.firstName || '';

        return null; // Unknown — send to LLM
    }

    /** Applies an answer to a form element based on its type. */
    private async applyFormAnswer(page: Page, q: FormQuestion, answer: string): Promise<void> {
        if (!answer) return;
        try {
            if (q.type === 'text' || q.type === 'textarea') {
                await page.evaluate((sel: string, val: string) => {
                    const el = document.querySelector(sel) as HTMLInputElement | HTMLTextAreaElement | null;
                    if (!el || el.value.trim()) return;
                    el.focus();
                    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
                    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
                    if (setter) setter.call(el, val); else el.value = val;
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                }, q.selector, answer);
            } else if (q.type === 'select') {
                await page.evaluate((sel: string, val: string) => {
                    const el = document.querySelector(sel) as HTMLSelectElement | null;
                    if (!el) return;
                    const opt = Array.from(el.options).find(o =>
                        o.text.toLowerCase().includes(val.toLowerCase()) ||
                        o.value.toLowerCase().includes(val.toLowerCase())
                    );
                    if (opt) { el.value = opt.value; el.dispatchEvent(new Event('change', { bubbles: true })); }
                }, q.selector, answer);
            } else if (q.type === 'radio') {
                await page.evaluate((fsSel: string, val: string) => {
                    const fs = document.querySelector(fsSel);
                    if (!fs) return;
                    const radios = Array.from(fs.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
                    const target = radios.find(r => {
                        const lbl = (
                            r.closest('label')?.textContent?.toLowerCase() ||
                            document.querySelector(`label[for="${r.id}"]`)?.textContent?.toLowerCase() ||
                            r.value.toLowerCase() || ''
                        );
                        return lbl.includes(val.toLowerCase());
                    });
                    if (target) { target.checked = true; target.click(); target.dispatchEvent(new Event('change', { bubbles: true })); }
                }, q.selector, answer);
            }
        } catch { /* skip silently */ }
    }

    /** Sends unanswered questions to Groq/NVIDIA in one batch and returns answers. */
    private async getLLMAnswers(questions: FormQuestion[], profile: any): Promise<{ question: FormQuestion; answer: string }[]> {
        const apiKey = process.env.GROQ_API_KEY;
        const nvidiaKey = process.env.NVIDIA_API_KEY;
        if (!apiKey && !nvidiaKey) return [];

        const appData: any = (() => { try { return JSON.parse(profile.applicationData || '{}'); } catch { return {}; } })();
        const context = `You are filling out a job application for ${profile.firstName} ${profile.lastName}.
Profile: ${profile.major || 'Computer Science'} student at ${profile.university}, graduating ${profile.graduationMonth || 'May'} ${profile.graduationYear || '2027'}, GPA ${profile.gpa || '3.5'}.
Location: ${profile.location || 'San Francisco, CA'}. Skills: ${appData.topSkills || 'Python, JavaScript, React, Node.js'}.
Summary: ${appData.experienceSummary || ''}

Rules:
- For radio/select questions with listed options, respond with EXACTLY one of those options verbatim.
- For text/textarea questions, write 2-3 concise professional sentences. Do not invent facts.
- Respond ONLY with a valid JSON array: [{"label":"...","answer":"..."}, ...]`;

        const questionsText = questions.map((q, i) => {
            const opts = q.options.length ? `\n   Options: ${q.options.join(' | ')}` : '';
            return `${i + 1}. [${q.type}] ${q.label}${opts}`;
        }).join('\n');

        try {
            const groq = apiKey
                ? new Groq({ apiKey })
                : new Groq({ apiKey: nvidiaKey!, baseURL: 'https://integrate.api.nvidia.com/v1' });
            const { choices } = await groq.chat.completions.create({
                model: apiKey ? 'llama-3.3-70b-versatile' : 'nvidia/llama-3.1-nemotron-nano-8b-v1',
                messages: [
                    { role: 'system', content: context },
                    { role: 'user', content: `Answer these application questions:\n\n${questionsText}` },
                ],
                max_tokens: 600,
            });
            const raw = choices[0]?.message?.content?.trim() || '[]';
            const jsonMatch = raw.match(/\[[\s\S]*\]/);
            const parsed: Array<{ label: string; answer: string }> = jsonMatch ? JSON.parse(jsonMatch[0]) : [];
            return questions.map(q => {
                const match = parsed.find(a =>
                    a.label === q.label ||
                    q.label.toLowerCase().includes(a.label.toLowerCase().slice(0, 40)) ||
                    a.label.toLowerCase().includes(q.label.toLowerCase().slice(0, 40))
                );
                return { question: q, answer: match?.answer || '' };
            }).filter(r => r.answer);
        } catch (err) {
            console.warn('[AutoApply] LLM batch answering failed:', (err as Error).message);
            return [];
        }
    }

    /** Fills all unanswered fields: rule-based first, then LLM for anything unknown. */
    private async answerCustomQuestions(page: Page, profile: any, _knownFields: string[]) {
        try {
            const questions = await this.extractAllFormQuestions(page);
            if (!questions.length) return;
            console.log(`[AutoApply] Scanning ${questions.length} form field(s)...`);
            const llmQueue: FormQuestion[] = [];

            for (const q of questions) {
                const answer = this.resolveKnownAnswer(q.label, q.options, profile);
                if (answer !== null && answer !== '') {
                    await this.applyFormAnswer(page, q, answer);
                    console.log(`[AutoApply]  ✓ "${q.label.slice(0, 55)}" → "${answer.slice(0, 35)}"`);
                } else if (answer === null && q.label.length > 5) {
                    llmQueue.push(q);
                }
            }

            if (llmQueue.length > 0) {
                console.log(`[AutoApply] Asking LLM for ${llmQueue.length} unknown question(s)...`);
                const llmAnswers = await this.getLLMAnswers(llmQueue, profile);
                for (const { question, answer } of llmAnswers) {
                    if (answer) {
                        await this.applyFormAnswer(page, question, answer);
                        console.log(`[AutoApply]  ✓ LLM: "${question.label.slice(0, 55)}" → "${answer.slice(0, 35)}"`);
                    }
                }
            }
        } catch (err) {
            console.warn('[AutoApply] answerCustomQuestions error:', (err as Error).message);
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
