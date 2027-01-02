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
import type { FormField } from './extract';
import { GENERIC, HANDS_OFF_MESSAGE, isAccountSite, isHandsOff, asksToSignIn, findForm, formSignature, looksLikeForm, reachForm, readFields } from './generic';
import { companyKey, resolveField, type AnswerContext, type Resolved } from './answers';
import { checkAnswers, readFormValues, sameValue, type CheckItem } from './verify';
import { normalizeQuestion } from '../ext/question';
import { fillField, readButtonOptions, readComboboxOptions } from './fill';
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
    /** Answers Claude drafted for this job (scripts/mcp.ts), by question. */
    drafts?: Array<{ question: string; answer: string }>;
}

export interface NeedsItem { key: string; question: string; reason: string; options?: string[]; suggested?: string; field?: string }
export interface AnswerLog { question: string; answer: string; source: string; field?: string }

export type FillResult =
    | { status: 'READY'; needs: NeedsItem[]; answers: AnswerLog[] }
    | { status: 'CLOSED' }
    /** You have to do something on the page first. Filling goes on by itself afterwards. */
    | { status: 'WAITING'; message: string }
    | { status: 'FAILED'; error: string };

type Surface = Page | Frame;
type Planned = { f: FormField; r: Resolved };

/** What we know about the form in one tab, so later steps and follow-up questions can be filled in too. */
export interface FormState {
    /** Questions already dealt with on the page that's showing. */
    seen: Set<string>;
    started: boolean;
    host: string;
    signature: string;
    /** A changed page has to hold still for two looks before we touch it. */
    pending: string;
    needs: NeedsItem[];
    answers: AnswerLog[];
}
export const newFormState = (): FormState => ({ seen: new Set(), started: false, host: '', signature: '', pending: '', needs: [], answers: [] });
const keyOf = (f: FormField) => `${f.kind}|${normalizeQuestion(f.label)}`;
const hostOf = (page: Page) => { try { return new URL(page.url()).hostname.split('.').slice(-2).join('.'); } catch { return ''; } };
/** A box for your resume. On unfamiliar sites the only upload box counts, unless it says it's for something else. */
const isResume = (f: FormField, fields: FormField[], any: boolean) => f.kind === 'file' && (/resume|cv|curriculum/i.test(`${f.label} ${f.name} ${f.id}`)
    || (any && fields.filter(x => x.kind === 'file').length === 1 && !/cover|transcript|portfolio|photo|picture|sample|letter|other|additional/i.test(`${f.label} ${f.name} ${f.id}`)));

const target = (f: FormField) => ({ aa: f.aa, kind: f.kind, optionIds: f.optionIds });

async function currentValues(s: Surface, fields: FormField[]): Promise<Record<string, string | null>> {
    return s.evaluate(readFormValues, fields.map(target)).catch(() => ({}));
}

export async function fillApplication(page: Page, job: ApplyJob, ctx: FillContext, state: FormState = newFormState(), opts: { inPlace?: boolean } = {}): Promise<FillResult> {
    // "Fill this page": whatever is showing, without going anywhere, and only what's still empty.
    if (opts.inPlace) {
        state.signature = await formSignature(page);
        const { s, fields } = await findForm(page);
        if (!fields.length) return { status: 'WAITING', message: 'There are no boxes to fill in on this page. Go to the application form and AutoApply fills it in.' };
        await fillFields(page, s, fields, job, ctx, state, { any: true, onlyEmpty: true });
        return { status: 'READY', needs: state.needs, answers: state.answers };
    }

    if (isHandsOff(job.applyUrl)) {
        await page.goto(job.applyUrl, { waitUntil: 'commit', timeout: 45000 }).catch(() => {});
        return { status: 'WAITING', message: HANDS_OFF_MESSAGE };
    }
    const site = siteFor(job.applyAts) ?? GENERIC;
    const url = site.formUrl(job.applyUrl);
    ctx.log(`  open ${url}`);
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(e => e as Error);
    if (resp instanceof Error) return { status: 'FAILED', error: `Could not open the page: ${resp.message.split('\n')[0]}` };
    if (resp && (resp.status() === 404 || resp.status() === 410)) return { status: 'CLOSED' };

    if (site !== GENERIC) {
        // Ashby and new Greenhouse render the form client-side.
        await (await formSurface(page)).locator('input[type="file"], input[type="email"], input[name*="email" i]').first().waitFor({ state: 'attached', timeout: 15000 }).catch(() => {});
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        if (await isClosed(page, site)) return { status: 'CLOSED' };
        const s = await formSurface(page);
        const fields = await readFields(s);
        if (fields.length >= 2) {
            state.signature = await formSignature(page);
            await fillFields(page, s, fields, job, ctx, state, {});
            return { status: 'READY', needs: state.needs, answers: state.answers };
        }
        // Some companies send these links to their own page. Carry on as for any other site.
    }

    const reached = await reachForm(page, ctx.log);
    state.signature = await formSignature(page);
    if (reached.at === 'closed') return { status: 'CLOSED' };
    if (reached.at === 'you') return { status: 'WAITING', message: reached.message };
    await fillFields(page, reached.s, reached.fields, job, ctx, state, { any: true });
    return { status: 'READY', needs: state.needs, answers: state.answers };
}

/**
 * Looks at an open tab again. When you've moved to the next step, or an answer brought up
 * another question, fills in what's new and still empty. Null when there was nothing to do.
 */
export async function continueFilling(page: Page, job: ApplyJob, loadContext: () => Promise<FillContext>, state: FormState): Promise<FillResult | null> {
    const signature = await formSignature(page);
    if (signature === state.signature) return null;
    if (signature !== state.pending) { state.pending = signature; return null; }
    state.signature = signature;
    if (!signature.replace(/~/g, '') || isHandsOff(page.url()) || isAccountSite(page.url()) || await asksToSignIn(page)) return null;
    const { s, fields } = await findForm(page);
    const sameForm = state.started && state.host === hostOf(page);
    if (!sameForm && !looksLikeForm(fields, true)) return null;
    const now = new Set(fields.map(keyOf));
    for (const k of state.seen) if (!now.has(k)) state.seen.delete(k);
    // Reading the page numbers its fields afresh, so point the open questions at the new numbers.
    const byLabel = new Map(fields.map(f => [normalizeQuestion(f.label), f]));
    state.needs = state.needs.flatMap(n => { const f = byLabel.get(normalizeQuestion(n.question)); return f ? [{ ...n, field: f.aa }] : []; });
    state.answers = state.answers.map(a => ({ ...a, field: byLabel.get(normalizeQuestion(a.question))?.aa }));
    if (fields.some(f => !state.seen.has(keyOf(f)) && !f.answered)) await fillFields(page, s, fields, job, await loadContext(), state, { any: true, onlyEmpty: true });
    return { status: 'READY', needs: state.needs, answers: state.answers };
}

/** Puts Claude's drafts into the open form: only into boxes that are still empty. */
export async function putDrafts(page: Page, drafts: Array<{ question: string; answer: string }>, state: FormState, resumePath: string): Promise<boolean> {
    let changed = false;
    for (const d of drafts) {
        const need = state.needs.find(n => normalizeQuestion(n.question) === normalizeQuestion(d.question));
        if (!need) continue;
        const { s, fields } = await findForm(page);
        const f = fields.find(x => normalizeQuestion(x.label) === normalizeQuestion(d.question));
        if (!f || f.answered || (f.kind !== 'text' && f.kind !== 'textarea')) continue;
        if (!await fillField(s, page, f, { value: d.answer, source: 'llm' }, resumePath)) continue;
        state.needs = state.needs.filter(n => n !== need);
        state.answers = [...state.answers.filter(a => normalizeQuestion(a.question) !== normalizeQuestion(d.question)), { question: f.label, answer: d.answer, source: 'llm', field: f.aa }];
        changed = true;
    }
    return changed;
}

async function fillFields(page: Page, s: Surface, allFields: FormField[], job: ApplyJob, ctx: FillContext, state: FormState, opts: { any?: boolean; onlyEmpty?: boolean }): Promise<void> {
    const any = !!opts.any;
    state.started = true;
    state.host = hostOf(page);
    let fields = allFields;
    const todo = (f: FormField) => !state.seen.has(keyOf(f)) && !(opts.onlyEmpty && f.answered);

    // The resume goes first: sites parse it and pre-fill other fields.
    // The form's own upload box before an unlabelled one, which is often an "autofill from resume" pop-up.
    const uploads = fields.filter(f => isResume(f, fields, any) && todo(f));
    const resumeField = uploads.find(f => /resume|cv/i.test(f.label)) ?? uploads[0];
    let resumeOk = false;
    if (resumeField) {
        const wanted = new Set(fields.filter(todo).map(keyOf));
        resumeOk = await fillField(s, page, resumeField, { file: 'resume', source: 'profile' }, ctx.resumePath);
        if (any) await page.waitForTimeout(1500);
        fields = await readFields(s, any);
        if (opts.onlyEmpty) for (const f of fields) if (f.answered && f.kind !== 'file' && wanted.has(keyOf(f))) state.answers.push({ question: f.label, answer: f.picked ?? f.value ?? 'chosen', source: 'skip', field: f.aa });
    }
    const handled = new Set(state.seen);
    for (const f of fields) state.seen.add(keyOf(f));
    fields = fields.filter(f => !handled.has(keyOf(f)) && !(opts.onlyEmpty && f.answered));

    const needs: NeedsItem[] = [];
    const notes: PageNote[] = [];
    const answers: AnswerLog[] = [];
    // Corrections are saved for this company's form only ("GPA" -> "N/A" on one form must not
    // blank your GPA everywhere).
    const here = (label: string) => companyKey(normalizeQuestion(label), job.company);
    const ask = (f: FormField, n: NeedsItem) => { needs.push({ ...n, field: n.field ?? f.aa }); notes.push({ ...target(f), label: f.label, kind: 'check', text: n.reason }); };
    if (resumeField && !resumeOk) {
        const f = fields.find(x => x.kind === 'file' && x.label === resumeField.label) ?? resumeField;
        ask(f, { key: here(f.label), question: f.label, reason: 'Attach your resume here' });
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
        if (f.kind === 'combobox' && f.inputType === 'button') { f.options = await readButtonOptions(s, page, f); }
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
    const redone = new Set([...needs, ...answers].map(x => normalizeQuestion(x.question)));
    state.needs = [...state.needs.filter(n => !redone.has(normalizeQuestion(n.question))), ...needs];
    state.answers = [...state.answers.filter(a => !redone.has(normalizeQuestion(a.question))), ...answers];
    if (ctx.drafts?.length) await putDrafts(page, ctx.drafts, state, ctx.resumePath);
    return;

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
export async function looksSubmitted(page: Page, applyAts: string | null, state?: FormState): Promise<boolean> {
    if (page.isClosed()) return false;
    const site = siteFor(applyAts) ?? GENERIC;
    if (site === GENERIC) {
        if (!state?.started || state.host !== hostOf(page) || (await formSignature(page)).split('|').length > 3) return false;
    }
    const s = await formSurface(page);
    if (site.successUrl?.test(page.url())) return true;
    if (await s.locator(site.submitSelector).last().isVisible().catch(() => true)) return false;
    return site.success.test(await s.locator('body').innerText({ timeout: 2000 }).catch(() => ''));
}
