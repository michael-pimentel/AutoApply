/**
 * Opens one job's application form and fills in what it can, then stops. It never presses
 * Submit: you review the form and send it yourself.
 *
 * Fast part first (resume, profile, your saved answers), then AI drafts if the AI is
 * available. Anything unsure is left blank or marked in the page for you to check.
 */
import type { Page, Frame } from 'playwright-core';
import type { UserProfile } from '@prisma/client';
import { getLLMProvider } from '../llm/providers';
import type { AnswerDeps } from '../ext/answer';
import { extractFormFields, type FormField } from './extract';
import { companyKey, resolveField, type AnswerContext, type Resolved } from './answers';
import { checkAnswers, readFormValues, sameValue, type CheckItem } from './verify';
import { normalizeQuestion } from '../ext/question';
import { fillField, readComboboxOptions } from './fill';
import { formSurface, isClosed, siteFor } from './sites';
import { showNotes, type PageNote } from './notes';

export interface ApplyJob {
    id: string;
    title: string;
    company: string;
    applyUrl: string;
    applyAts: string | null;
    descriptionText: string | null;
}

export interface FillContext {
    profile: UserProfile;
    bank: Map<string, string>;
    resumeText: string;
    resumePath: string;
    autoAcknowledgePrivacy: boolean;
    log: (msg: string) => void;
    /** Companies you already applied to (lowercased names). */
    appliedCompanies?: Set<string>;
    /** Show the in-page list of things to check. Off in the desktop window, which has its own. */
    panel?: boolean;
}

export interface NeedsItem { key: string; question: string; reason: string; options?: string[]; suggested?: string; field?: string }
export interface AnswerLog { question: string; answer: string; source: string; field?: string }

export type FillResult =
    | { status: 'READY'; needs: NeedsItem[]; answers: AnswerLog[] }
    | { status: 'CLOSED' }
    | { status: 'FAILED'; error: string };

type Surface = Page | Frame;
type Planned = { f: FormField; r: Resolved };

const SHIM = 'window.__name = window.__name || (function (f) { return f; });';

async function readFields(s: Surface): Promise<FormField[]> {
    await s.evaluate(SHIM).catch(() => {});
    return s.evaluate(extractFormFields);
}

const target = (f: FormField) => ({ aa: f.aa, kind: f.kind, optionIds: f.optionIds });

async function currentValues(s: Surface, fields: FormField[]): Promise<Record<string, string | null>> {
    return s.evaluate(readFormValues, fields.map(target)).catch(() => ({}));
}

export async function fillApplication(page: Page, job: ApplyJob, ctx: FillContext): Promise<FillResult> {
    const site = siteFor(job.applyAts);
    if (!site) return { status: 'FAILED', error: `AutoApply can't fill in ${job.applyAts ?? 'this site'}` };

    const url = site.formUrl(job.applyUrl);
    ctx.log(`  open ${url}`);
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(e => e as Error);
    if (resp instanceof Error) return { status: 'FAILED', error: `Could not open the page: ${resp.message.split('\n')[0]}` };
    if (resp && resp.status() === 404) return { status: 'CLOSED' };
    // Ashby and new Greenhouse render the form client-side.
    await (await formSurface(page)).locator('input[type="file"], input[type="email"], input[name*="email" i]').first().waitFor({ state: 'attached', timeout: 15000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    if (await isClosed(page, site)) return { status: 'CLOSED' };

    let s = await formSurface(page);
    let fields = await readFields(s);
    if (!fields.some(f => /e-?mail/i.test(`${f.label} ${f.name ?? ''} ${f.inputType ?? ''}`))) {
        // Some Greenhouse boards hide the form behind an "Apply" button. There is no form yet,
        // so this can't be the one that submits it.
        const apply = s.locator('a:has-text("Apply"), button:has-text("Apply for this job"), button:has-text("Apply")').first();
        if (fields.length < 2 && await apply.isVisible().catch(() => false)) {
            await apply.click().catch(() => {});
            await page.waitForTimeout(2500);
            s = await formSurface(page);
            fields = await readFields(s);
        }
    }
    if (fields.length < 2) return { status: 'FAILED', error: 'Could not find the application form on the page.' };

    // The resume goes first: sites parse it and pre-fill other fields.
    const resumeField = fields.find(f => f.kind === 'file' && /resume|cv/i.test(`${f.label} ${f.name} ${f.id}`));
    let resumeOk = false;
    if (resumeField) {
        resumeOk = await fillField(s, page, resumeField, { file: 'resume', source: 'profile' }, ctx.resumePath);
        fields = await readFields(s);
    }

    const needs: NeedsItem[] = [];
    const notes: PageNote[] = [];
    const answers: AnswerLog[] = [];
    // Corrections are saved for this company's form only ("GPA" -> "N/A" on one form must not
    // blank your GPA everywhere).
    const here = (label: string) => companyKey(normalizeQuestion(label), job.company);
    const ask = (f: FormField, n: NeedsItem) => { needs.push({ ...n, field: n.field ?? f.aa }); notes.push({ ...target(f), label: f.label, kind: 'check', text: n.reason }); };
    if (resumeField && !resumeOk) {
        const f = fields.find(x => x.kind === 'file' && x.label === resumeField.label);
        if (f) ask(f, { key: here(f.label), question: f.label, reason: 'Attach your resume here' });
    }

    let aiWanted = false;
    const deps: AnswerDeps = {
        findBankAnswer: async key => { const a = ctx.bank.get(key); return a ? { answer: a, updatedAt: new Date() } : null; },
        loadProfile: async () => ctx.profile,
        loadResumeText: async () => ctx.resumeText,
        job: { id: job.id, title: job.title, companyName: job.company, descriptionText: job.descriptionText ?? '' },
        // First pass: note that a question needs the AI, and come back to it later.
        provider: () => { aiWanted = true; throw new Error('later'); },
    };
    const known: AnswerContext = {
        profile: ctx.profile, bank: ctx.bank, autoAcknowledgePrivacy: ctx.autoAcknowledgePrivacy, company: job.company, llm: deps,
        appliedBeforeHere: ctx.appliedCompanies?.has(job.company.toLowerCase()) ?? false,
    };

    /** Fill, then read the form back: what it shows must be what we meant. */
    const put = async (batch: Planned[]) => {
        const failed = new Set<Planned>();
        for (const p of batch) if (!await fillField(s, page, p.f, p.r, ctx.resumePath)) failed.add(p);
        await page.waitForTimeout(400);
        const shown = await currentValues(s, batch.map(p => p.f));
        for (const p of batch) {
            const want = p.f.picked ?? p.r.value;
            const actual = shown[p.f.aa];
            const dialCode = /country/i.test(p.f.label) && /^\+\d/.test(actual ?? '') && !!p.f.picked?.includes(actual!);
            const stuck = !want || p.r.check || actual === undefined || dialCode || sameValue(want, actual, p.f.kind);
            if (failed.has(p) || !stuck) {
                ask(p.f, {
                    key: here(p.f.label), question: p.f.label, options: p.f.options, suggested: p.r.value,
                    reason: actual ? `This shows “${actual.slice(0, 80)}”. Expected “${(p.r.value ?? '').slice(0, 80)}”.` : `Couldn’t fill this in. Your answer: “${(p.r.value ?? '').slice(0, 80)}”`,
                });
            } else answers.push({ question: p.f.label, answer: want ?? 'checked', source: p.r.source, field: p.f.aa });
        }
    };

    const facts: Planned[] = [];
    const later: FormField[] = [];
    const sitePrefilled: FormField[] = [];
    for (const f of fields) {
        if (f.kind === 'file' && resumeField && f.label === resumeField.label) continue;
        if (f.kind === 'combobox' && !f.options?.length && !/location|city|country|state|school|university|degree|discipline|major/i.test(f.label)) {
            const opts = await readComboboxOptions(s, page, f);
            if (opts.length) f.options = opts;
        }
        aiWanted = false;
        const r = await resolveField(f, known);
        if (aiWanted && !r.value) later.push(f);
        else if (r.needs) ask(f, r.needs);
        else if (r.source !== 'skip') facts.push({ f, r });
        else if (f.value && (f.kind === 'text' || f.kind === 'textarea')) sitePrefilled.push(f);
    }
    await put(facts);
    for (const f of sitePrefilled) answers.push({ question: f.label, answer: f.value!, source: 'skip', field: f.aa });
    for (const f of sitePrefilled) notes.push({ ...target(f), label: f.label, kind: 'check', text: 'The site filled this in from your resume. Make sure it’s right.' });
    ctx.log(`  filled ${answers.length} field(s), ${needs.length} left for you, ${later.length} for the AI`);
    await showNotes(s, { filled: answers.length, notes, drafting: later.length, panel: ctx.panel });

    if (later.length) {
        await draftWithAi();
        await showNotes(s, { filled: answers.length, notes, drafting: 0, panel: ctx.panel });
    }
    return { status: 'READY', needs, answers };

    async function draftWithAi() {
        let aiError = '';
        const provider = () => {
            let real: ReturnType<typeof getLLMProvider>;
            try { real = getLLMProvider(); } catch (e) { aiError = e instanceof Error ? e.message : String(e); throw e; }
            return { name: real.name, complete: (m: Parameters<typeof real.complete>[0]) => real.complete(m).catch(e => { aiError = String(e?.message ?? e); throw e; }) };
        };
        const before = await currentValues(s, later);
        const drafted = await Promise.all(later.map(async f => ({ f, r: await resolveField(f, { ...known, llm: { ...deps, provider } }) })));
        if (aiError) ctx.log(`  AI unavailable: ${aiError.slice(0, 120)}`);

        const ready = drafted.filter(p => p.r.value);
        const items: CheckItem[] = ready.map((p, i) => ({ i, question: p.f.label, options: p.f.options, answer: p.r.value!, applicantSaid: p.r.said, source: p.r.source }));
        const { flags } = await checkAnswers(items, { profile: ctx.profile, resumeText: ctx.resumeText, job, provider });
        const flagged = new Map(flags.map(fl => [fl.i, fl]));

        // You may already be typing in the open tab: never overwrite a field you've touched.
        const nowShown = await currentValues(s, later);
        const good = ready.filter((p, i) => !flagged.has(i) && (nowShown[p.f.aa] ?? '') === (before[p.f.aa] ?? ''));
        await put(good);
        for (const p of good) if (p.r.source === 'llm') notes.push({ ...target(p.f), label: p.f.label, kind: 'ai', text: 'Written by AI. Read it before you submit.' });
        ready.forEach((p, i) => {
            const fl = flagged.get(i);
            if (fl) ask(p.f, { key: here(p.f.label), question: p.f.label, reason: `Left blank: ${fl.reason}`, options: p.f.options, suggested: fl.suggestion });
        });
        for (const p of drafted) {
            if (p.r.value || !(p.r.needs || p.f.required)) continue;
            // An essay ("Why us?") is about this company: never reuse it on another one's form.
            ask(p.f, { key: p.f.kind === 'textarea' ? here(p.f.label) : p.r.needs?.key ?? normalizeQuestion(p.f.label), question: p.f.label, options: p.f.options, reason: aiError ? 'Yours to answer (the AI isn’t available)' : p.r.needs?.reason ?? 'Yours to answer' });
        }
    }
}

/** Did you submit it? True once the confirmation shows and the form is gone. */
export async function looksSubmitted(page: Page, applyAts: string | null): Promise<boolean> {
    const site = siteFor(applyAts);
    if (!site || page.isClosed()) return false;
    const s = await formSurface(page);
    if (site.successUrl?.test(page.url())) return true;
    if (await s.locator(site.submitSelector).last().isVisible().catch(() => true)) return false;
    return site.success.test(await s.locator('body').innerText({ timeout: 2000 }).catch(() => ''));
}
