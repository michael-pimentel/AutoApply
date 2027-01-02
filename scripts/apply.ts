/**
 * The form filler. Fills in the jobs you clicked (status OPENING) in their tabs inside the
 * AutoApply window, and leaves them for you. Without the desktop window (npm run app) it
 * opens a Chrome window with its own profile instead. It never submits. When it sees a confirmation page after you
 * submit, it marks the job as applied. Close the window to stop it.
 *
 *   npx tsx scripts/apply.ts                -- open whatever you clicked in the app
 *   npx tsx scripts/apply.ts --job <jobId>  -- open and fill one job, without tracking it
 */
import 'dotenv/config';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { db } from '../lib/db/db';
import { getOwnerUser } from '../lib/auth/owner';
import { ARTIFACT_DIR, LOCK_FILE, applierRunning } from '../lib/apply/launcher';
import { continueFilling, fillApplication, looksSubmitted, newFormState, putDrafts, type ApplyJob, type FillContext, type FillResult, type FormState } from '../lib/apply/run';
import { ensureDbRunning } from './db';

const args = process.argv.slice(2);
const ONE_JOB = args.includes('--job') ? args[args.indexOf('--job') + 1] : null;
const PROFILE_DIR = path.join(process.cwd(), '.chrome-profile');
const IDLE_EXIT_MS = 60_000; // no tabs left and nothing to open
const AT_ONCE = 3;

const log = (msg: string) => console.log(`[${new Date().toLocaleTimeString()}] ${msg}`);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** A new tab that doesn't pull you away from the form you're reading. */
async function openTab(browser: BrowserContext, front: boolean): Promise<Page> {
    const blank = browser.pages().find(p => p.url() === 'about:blank' && !claimed.has(p));
    let page = blank;
    if (!page && !front && browser.pages().length) {
        const cdp = await browser.newCDPSession(browser.pages()[0]);
        const opened = browser.waitForEvent('page', { timeout: 5000 }).catch(() => undefined);
        await cdp.send('Target.createTarget', { url: 'about:blank', background: true }).catch(() => {});
        page = await opened;
        await cdp.detach().catch(() => {});
    }
    page ??= await browser.newPage();
    claimed.add(page);
    if (front) await page.bringToFront().catch(() => {});
    return page;
}
const claimed = new WeakSet<Page>();

/** The AutoApply window's own tabs, when it started us. */
const CDP_FILE = process.env.AUTOAPPLY_CDP_FILE;
const marker = (jobId: string) => `#aa-job=${encodeURIComponent(jobId)}`;

/** "Fill this page": the window writes which of its tabs to fill in, as it stands. */
async function tabToFill(app: Browser, jobId: string): Promise<Page | null> {
    const file = path.join(path.dirname(CDP_FILE!), 'fill', encodeURIComponent(jobId));
    if (!existsSync(file)) return null;
    const wanted = readFileSync(file, 'utf8').trim();
    unlinkSync(file);
    for (const page of app.contexts().flatMap(c => c.pages())) {
        const cdp = await page.context().newCDPSession(page).catch(() => null);
        const info = await cdp?.send('Target.getTargetInfo').catch(() => null);
        await cdp?.detach().catch(() => {});
        if (info?.targetInfo.targetId === wanted) return page;
    }
    return null;
}

async function desktopTab(app: Browser, jobId: string): Promise<Page | null> {
    for (let i = 0; i < 40; i++) {
        const page = app.contexts().flatMap(c => c.pages()).find(p => p.url().endsWith(marker(jobId)));
        if (page) return page;
        await sleep(250);
    }
    return null;
}

type Draft = { question: string; answer: string };
const draftsOf = (json: string | null | undefined): Draft[] => { try { const v = JSON.parse(json ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

async function loadContext(userId: string, appId?: string): Promise<FillContext> {
    const [profile, resume, prefs, bankRows, applied, app] = await Promise.all([
        db.userProfile.findUnique({ where: { userId } }),
        db.resume.findFirst({ where: { userId, isBase: true }, orderBy: { createdAt: 'desc' } }),
        db.userFilterPrefs.findUnique({ where: { userId } }),
        db.answerBank.findMany({ where: { userId } }),
        db.application.findMany({ where: { userId, status: 'SUBMITTED' }, select: { job: { select: { company: { select: { name: true } } } } } }),
        appId ? db.application.findUnique({ where: { id: appId }, select: { drafts: true } }) : null,
    ]);
    if (!profile) throw new Error('No profile yet -- fill in the Profile page first.');
    if (!resume) throw new Error('No base resume -- upload one on the Resumes page.');
    // A clean filename, since recruiters see it.
    const resumePath = path.join(ARTIFACT_DIR, `${[profile.firstName, profile.lastName].filter(Boolean).join('_') || 'Resume'}_Resume.pdf`);
    writeFileSync(resumePath, Buffer.from(resume.content, 'base64'));
    return {
        profile, resumePath, log,
        resumeText: resume.textContent ?? '',
        bank: new Map(bankRows.map(b => [b.normalizedKey, b.answer])),
        autoAcknowledgePrivacy: prefs?.autoAcknowledgePrivacy ?? false,
        panel: !CDP_FILE,
        drafts: draftsOf(app?.drafts),
        appliedCompanies: new Set(applied.map(r => r.job?.company.name.toLowerCase()).filter((n): n is string => !!n)),
    };
}

async function main() {
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    if (!ONE_JOB) {
        const state = applierRunning();
        if (state.running && state.pid !== process.pid) { log(`Already running (pid ${state.pid}).`); return; }
        writeFileSync(LOCK_FILE, `${process.pid}\n${new Date().toISOString()}`);
    }
    await ensureDbRunning();
    const owner = await getOwnerUser();
    const mine = { userId: owner.id };
    if (!ONE_JOB) {
        // Left over from a run that was cut off: back to Saved, so old clicks don't open by surprise.
        await db.application.updateMany({ where: { ...mine, status: { in: ['FILLING', 'SUBMITTING'] } }, data: { status: 'QUEUED' } });
        await db.application.updateMany({ where: { ...mine, status: 'OPENING', lastAttemptAt: { lt: new Date(Date.now() - 2 * 60_000) } }, data: { status: 'QUEUED' } });
    }

    let browserClosed = false;
    let desktop: Browser | null = null;
    let chrome: BrowserContext | null = null;
    if (CDP_FILE && !ONE_JOB) {
        desktop = await chromium.connectOverCDP(`http://127.0.0.1:${readFileSync(CDP_FILE, 'utf8').split('\n')[0].trim()}`);
        desktop.on('disconnected', () => { browserClosed = true; });
    } else {
        log('Opening Chrome...');
        chrome = await chromium.launchPersistentContext(PROFILE_DIR, {
            channel: 'chrome', headless: args.includes('--hidden'), viewport: null, args: ['--start-maximized'],
        });
        chrome.on('close', () => { browserClosed = true; });
    }

    const tabs = new Map<string, { page: Page; job: ApplyJob; state: FormState; busy: boolean; draftsAt: number }>();
    const save = async (appId: string, r: FillResult) => {
        if (r.status === 'READY') await db.application.updateMany({ where: { id: appId, status: { in: ['NEEDS_YOU', 'FILLING'] } }, data: { status: 'NEEDS_YOU', errorMessage: null, needsInput: r.needs.length ? JSON.stringify(r.needs) : null, answersLog: JSON.stringify(r.answers) } });
    };
    const filling = new Set<Promise<void>>();
    const listening = new WeakSet<Page>();

    try {
        if (ONE_JOB) {
            const job = await db.job.findUnique({ where: { id: ONE_JOB }, include: { company: true } });
            if (!job) throw new Error(`No job ${ONE_JOB}`);
            const result = await fillApplication(await openTab(chrome!, true), toApplyJob(job), await loadContext(owner.id));
            log(`Result: ${JSON.stringify(result, null, 2)}`);
            const hold = Number(process.env.APPLY_HOLD_SECONDS ?? 600);
            for (let i = 0; i < hold && !browserClosed; i++) await sleep(1000);
            return;
        }

        let lastActivity = Date.now();
        while (!browserClosed) {
            const drafted = tabs.size ? await db.application.findMany({ where: { id: { in: [...tabs.keys()] }, drafts: { not: null } }, select: { id: true, drafts: true, updatedAt: true } }) : [];
            for (const [appId, t] of tabs) {
                if (t.page.isClosed()) { tabs.delete(appId); continue; }
                if (t.busy) continue;
                if (await looksSubmitted(t.page, t.job.applyAts, t.state).catch(() => false)) {
                    await db.application.updateMany({ where: { id: appId }, data: { status: 'SUBMITTED', submittedAt: new Date(), errorMessage: null, needsInput: null } });
                    log('  you submitted one -- marked as applied');
                    tabs.delete(appId); // the tab stays open so you can read the confirmation
                    continue;
                }
                // You went on to the next step, or an answer brought up another question: fill that in too.
                t.busy = true;
                const more = continueFilling(t.page, t.job, () => loadContext(owner.id, appId), t.state)
                    .then(async r => {
                        if (r) await save(appId, r);
                        // Drafts from Claude go straight into the open form, if their boxes are still empty.
                        const d = drafted.find(a => a.id === appId);
                        if (!d || d.updatedAt.getTime() <= t.draftsAt) return;
                        t.draftsAt = d.updatedAt.getTime();
                        if (await putDrafts(t.page, draftsOf(d.drafts), t.state, '')) await save(appId, { status: 'READY', needs: t.state.needs, answers: t.state.answers });
                    })
                    .catch(() => { /* the page moved on; look again next time */ })
                    .finally(() => { t.busy = false; filling.delete(more); });
                filling.add(more);
            }

            const next = [...tabs.values()].filter(t => t.busy).length < AT_ONCE
                ? await db.application.findMany({ where: { ...mine, status: 'OPENING' }, orderBy: { lastAttemptAt: 'asc' }, take: 2, include: { job: { include: { company: true } } } })
                : [];
            const app = next[0];
            if (!app) {
                if (tabs.size || filling.size) lastActivity = Date.now();
                else if (Date.now() - lastActivity > IDLE_EXIT_MS) break;
                await sleep(1000);
                continue;
            }
            lastActivity = Date.now();

            const inPlace = desktop && app.jobId ? await tabToFill(desktop, app.jobId) : null;
            const open = inPlace ? undefined : tabs.get(app.id);
            // In the desktop window, "Fill in again" resets the tab to its marker first.
            if (open && !open.page.isClosed() && !open.page.url().endsWith(marker(app.jobId ?? ''))) {
                await db.application.update({ where: { id: app.id }, data: { status: 'NEEDS_YOU' } });
                await open.page.bringToFront().catch(() => {});
                continue;
            }
            const job = app.job;
            if (!job) { await db.application.update({ where: { id: app.id }, data: { status: 'FAILED', errorMessage: 'Job no longer exists' } }); continue; }

            await db.application.update({ where: { id: app.id }, data: { status: 'FILLING', attempts: { increment: 1 } } });
            log(`Opening: ${job.company.name} -- ${job.title}`);
            // One job clicked: show it. A batch: only the first one, so tabs don't jump around.
            const page = inPlace ? inPlace : desktop
                ? await desktopTab(desktop, job.id)
                : await openTab(chrome!, tabs.size === 0 || (next.length === 1 && filling.size === 0));
            if (!page) { // you closed the tab before we got to it
                await db.application.updateMany({ where: { id: app.id, status: 'FILLING' }, data: { status: 'QUEUED' } });
                continue;
            }
            // Playwright cancels a site's "Are you sure?" boxes unless someone listens. They're yours to answer.
            if (!listening.has(page)) { listening.add(page); page.on('dialog', () => {}); }
            const tab = { page, job: toApplyJob(job), state: newFormState(), busy: true, draftsAt: 0 };
            tabs.set(app.id, tab);
            const task = (async () => {
                // Read fresh each time: picks up profile edits and newly saved answers.
                const result = await fillApplication(page, tab.job, await loadContext(owner.id, app.id), tab.state, { inPlace: !!inPlace });
                const update = result.status === 'READY'
                    ? { status: 'NEEDS_YOU', errorMessage: null, needsInput: result.needs.length ? JSON.stringify(result.needs) : null, answersLog: JSON.stringify(result.answers) }
                    : result.status === 'WAITING' ? { status: 'NEEDS_YOU', errorMessage: result.message, needsInput: null, answersLog: null }
                    : result.status === 'CLOSED' ? { status: 'FAILED', errorMessage: 'The posting is closed.' }
                    : { status: 'FAILED', errorMessage: result.error };
                // Only if it's still being filled: you may have submitted it already.
                await db.application.updateMany({ where: { id: app.id, status: 'FILLING' }, data: update });
                if (result.status === 'CLOSED') await db.job.update({ where: { id: job.id }, data: { closedAt: new Date() } });
                log(`  ${job.company.name}: ${result.status === 'READY' ? 'ready for you' : update.errorMessage}`);
            })().catch(async err => {
                const message = err instanceof Error ? err.message.split('\n')[0] : String(err);
                log(`  ERROR: ${message}`);
                await db.application.updateMany({ where: { id: app.id, status: 'FILLING' }, data: { status: page.isClosed() ? 'QUEUED' : 'FAILED', errorMessage: page.isClosed() ? null : message.slice(0, 500) } });
            });
            filling.add(task);
            void task.finally(() => { tab.busy = false; filling.delete(task); });
        }
    } finally {
        await Promise.allSettled(filling);
        if (!ONE_JOB) await db.application.updateMany({ where: { ...mine, status: { in: ['FILLING', 'OPENING'] } }, data: { status: 'QUEUED' } });
        // For the desktop window this only disconnects.
        if (!browserClosed) await (desktop ?? chrome)?.close().catch(() => {});
        if (!ONE_JOB && existsSync(LOCK_FILE)) unlinkSync(LOCK_FILE);
        await db.$disconnect();
        log('Form filler stopped.');
    }
}

function toApplyJob(job: { id: string; title: string; applyUrl: string; applyAts: string | null; descriptionText: string | null; company: { name: string } }): ApplyJob {
    return { id: job.id, title: job.title, company: job.company.name, applyUrl: job.applyUrl, applyAts: job.applyAts, descriptionText: job.descriptionText };
}

main().catch(err => {
    console.error(err);
    if (existsSync(LOCK_FILE)) { try { unlinkSync(LOCK_FILE); } catch { /* ignore */ } }
    process.exit(1);
});
