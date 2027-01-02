/**
 * Finding the application form on a site we have no rules for: a company's own careers page,
 * Workday, iCIMS, Workable and so on. It may press "Apply" to get from a posting to its
 * form, never anything that sends, continues or creates an account.
 */
import type { Frame, Page } from 'playwright-core';
import { extractFormFields, type FormField } from './extract';
import type { Site } from './sites';

type Surface = Page | Frame;
const SHIM = 'window.__name = window.__name || (function (f) { return f; });';

export const GENERIC: Site = {
    kind: 'OTHER',
    formUrl: url => url,
    submitSelector: 'button:has-text("Submit"), input[type="submit"][value*="Submit" i]',
    success: /thank(s| you) for (applying|your application|submitting your application)|application (has been |was |is )?(successfully )?(submitted|received)|we(.ve| have) received your application|successfully (applied|submitted your application)/i,
    closed: /no longer (open|accepting|available|active|posted)|(position|job|posting|role) (has been |is |was )(filled|closed|expired)|job (not found|has expired)|page (not found|you are looking for doesn.t exist)|couldn.?t find (that|this|the) (page|job)/i,
};

/** Sites where you have an account and one press of Apply can send your saved profile. You press it there. */
const ACCOUNT_SITES = /(^|\.)(linkedin|indeed|ziprecruiter|glassdoor|wellfound|joinhandshake|dice|monster|simplyhired|ycombinator|workatastartup)\.(com|co)$/i;
export const isAccountSite = (url: string): boolean => { try { return ACCOUNT_SITES.test(new URL(url).hostname); } catch { return false; } };

/** Sites that refuse automated filling and lock you out for a while if they notice it. Left entirely to you. */
const HANDS_OFF = /(^|\.)smartrecruiters\.com$/i;
export const isHandsOff = (url: string): boolean => { try { return HANDS_OFF.test(new URL(url).hostname); } catch { return false; } };
export const HANDS_OFF_MESSAGE = 'This site doesn’t allow automatic filling. Your details are below, ready to copy.';
const BLOCKED = /access is temporarily restricted|unusual (activity|traffic)|verify (that )?you are (a )?human|are you a robot|checking your browser/i;

const APPLY_TEXT = /^(quick )?apply( now| here| online| today| manually| directly)?( (for|to))?( (this|the))?( (job|position|role|opening|opportunity))?( on (the )?(company|employer)('?s)? (web)?site)?\s*[→›»>↗]*$|^i.?m interested$|^(start|begin) (your |my |the |an )?application$|^apply without (an account|signing in)$/i;
/** True for a button that leads to a form. "Submit", "Next", "Easy Apply" and "Apply with LinkedIn" are not. */
export const leadsToForm = (text: string): boolean => APPLY_TEXT.test(text.replace(/\s+/g, ' ').trim());

const PERSONAL: RegExp[] = [/first name|given name|^(full |legal |your )?name\b/i, /last name|family name|surname/i, /e-?mail/i, /phone|mobile/i, /address|city|postal|zip/i, /resume|\bcv\b|cover letter/i, /linkedin|github|portfolio|website/i, /school|university|degree|education/i, /sponsor|authori[sz]ed to work|eligible to work/i, /experience|employer|job title/i];

/** An application, not a newsletter box, a job-alert sign-up or a search. */
export function looksLikeForm(fields: FormField[], pressedApply = false): boolean {
    const text = fields.map(f => `${f.label} ${f.name ?? ''} ${f.inputType ?? ''}`);
    const hits = PERSONAL.filter(re => text.some(t => re.test(t))).length;
    if (fields.some(f => f.kind === 'file') && fields.length >= 2) return true;
    return hits >= 3 || (pressedApply && (hits >= 2 || text.some(t => /e-?mail/i.test(t))));
}

export async function readFields(s: Surface, any = false): Promise<FormField[]> {
    await s.evaluate(SHIM).catch(() => {});
    return s.evaluate(extractFormFields, { any });
}

/** The frame holding the most form fields, with those fields. */
export async function findForm(page: Page): Promise<{ s: Surface; fields: FormField[] }> {
    let best: { s: Surface; fields: FormField[] } = { s: page, fields: [] };
    for (const frame of page.frames()) {
        if (/recaptcha|hcaptcha|challenges\.cloudflare|doubleclick|googletagmanager|youtube/i.test(frame.url())) continue;
        const fields = await readFields(frame, true).catch(() => []);
        if (fields.length > best.fields.length) best = { s: frame === page.mainFrame() ? page : frame, fields };
    }
    return best;
}

/** Changes when the page's visible questions change: a new step, or a follow-up question. */
export async function formSignature(page: Page): Promise<string> {
    const parts = await Promise.all(page.frames().map(f => f.evaluate(() => {
        const roots: Array<Document | ShadowRoot> = [document];
        for (let i = 0; i < roots.length; i++) for (const e of Array.from(roots[i].querySelectorAll('*'))) if (e.shadowRoot) roots.push(e.shadowRoot);
        return roots.flatMap(r => Array.from(r.querySelectorAll<HTMLInputElement>('input:not([type=hidden]), textarea, select, button[aria-haspopup="listbox"]')))
            .filter(e => e.type === 'file' || e.getClientRects().length > 0)
            .map(e => `${e.type}:${e.name || e.id || e.getAttribute('aria-label') || e.placeholder || ''}`).join('|');
    }).catch(() => '')));
    return parts.join('~');
}

export async function asksToSignIn(page: Page): Promise<boolean> {
    for (const f of page.frames()) if (await f.locator('input[type="password"]:visible').count().catch(() => 0)) return true;
    return false;
}

/** Presses the page's "Apply" button, if it has one. Links open in this same tab, so the form is easy to follow. */
async function pressApply(page: Page): Promise<boolean> {
    for (const frame of page.frames()) {
        const buttons = frame.locator('a:visible, button:visible, [role="button"]:visible');
        const texts = await buttons.evaluateAll(els => els.map(e => {
            const form = (e as HTMLButtonElement).form;
            // Inside a form with boxes to fill in, a button may be the one that sends it.
            if (form && form.querySelector('input:not([type=hidden]), textarea, select')) return '';
            return ((e as HTMLElement).innerText || e.getAttribute('aria-label') || '').trim();
        })).catch(() => [] as string[]);
        const all = texts.map((t, i) => ({ t, i })).filter(x => leadsToForm(x.t));
        const pick = all.find(x => /manually|without/i.test(x.t)) ?? all[0];
        // Some sites build their buttons out of plain boxes.
        const button = pick ? buttons.nth(pick.i) : frame.getByText(APPLY_TEXT).filter({ visible: true }).first();
        if (!pick && !await button.count().catch(() => 0)) continue;
        if (!pick && await button.evaluate(e => !!(e.closest('form')?.querySelector('input:not([type=hidden]), textarea, select'))).catch(() => true)) continue;
        await frame.evaluate(() => { window.open = ((u?: string | URL) => { if (u) location.href = String(u); return window; }) as typeof window.open; }).catch(() => {});
        await button.evaluate(e => { (e.closest('a') ?? e.querySelector('a'))?.setAttribute('target', '_self'); }).catch(() => {});
        await button.click({ timeout: 4000 }).catch(() => button.dispatchEvent('click').catch(() => {}));
        return true;
    }
    return false;
}

export type Reached =
    | { at: 'form'; s: Surface; fields: FormField[] }
    | { at: 'closed' }
    | { at: 'you'; message: string };

const SIGN_IN = 'Sign in or create an account here. AutoApply fills in each page after that.';

/** From a posting to its form. Stops where only you can go on: a sign-in, a check that you're human, a job site's own Apply. */
export async function reachForm(page: Page, log: (m: string) => void): Promise<Reached> {
    let pressed = 0;
    for (let round = 0; round < 4; round++) {
        // Wait for a form, a sign-in, or an Apply button to show up; many of these pages build slowly.
        const from = Date.now();
        const end = from + 20_000;
        let applied = false;
        while (Date.now() < end && !page.isClosed()) {
            if (await asksToSignIn(page)) return { at: 'you', message: SIGN_IN };
            const found = await findForm(page);
            if (looksLikeForm(found.fields, pressed > 0)) {
                await page.waitForTimeout(1200); // let the rest of it appear
                return { at: 'form', ...await findForm(page) };
            }
            if (isHandsOff(page.url())) return { at: 'you', message: HANDS_OFF_MESSAGE };
            if (isAccountSite(page.url())) return { at: 'you', message: 'Press Apply on this site yourself. If it leads to the company’s own form, AutoApply fills that in.' };
            // Right after a press, the same button can still be on screen for a moment.
            if (pressed < 3 && Date.now() - from > (round ? 4000 : 1500) && await pressApply(page)) { pressed++; applied = true; log('  pressed Apply to get to the form'); break; }
            // A page that has shown its text for a while and has no form or button isn't going to grow one.
            const text = Date.now() - from > 6000 ? await page.locator('body').innerText({ timeout: 2000 }).catch(() => '') : '';
            if (BLOCKED.test(text.slice(0, 3000)) && text.length < 3000) return { at: 'you', message: 'This site wants to check that you’re a person. Once you’re past that, AutoApply goes on.' };
            if (text.length > 600 && Date.now() - from > 11_000) break;
            await page.waitForTimeout(600);
        }
        if (!applied) break;
        await page.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(800);
    }
    const text = await page.locator('body').innerText({ timeout: 3000 }).catch(() => '');
    if (!pressed && GENERIC.closed.test(text.slice(0, 20_000))) return { at: 'closed' };
    return { at: 'you', message: 'Go to the application form on this site. AutoApply fills in each page when you reach it.' };
}
