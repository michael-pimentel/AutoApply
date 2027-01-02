/**
 * Second opinion before anything is submitted. Every answer the applier is about to send
 * (except verbatim contact fields) goes to the model in one batch along with your profile
 * and resume; anything it can't tie to those facts comes back flagged and the application
 * stops for you instead of being sent.
 *
 * Fails safe: if the check can't run or its reply can't be read, every answer that came
 * from the AI or from the site's own pre-fill is treated as flagged.
 */
import type { UserProfile } from '@prisma/client';
import type { ChatMessage, LLMProvider } from '../llm/providers/types';
import { profileFacts } from '../ext/answer';

export interface CheckItem {
    /** Position in the caller's list. */
    i: number;
    question: string;
    options?: string[];
    answer: string;
    /** The applicant's own answer when it was mapped onto one of the options. */
    applicantSaid?: string;
    /** profile | std | bank (your own words) | llm | site (pre-filled by the site from the resume) */
    source: string;
}

export interface Flag { i: number; reason: string; suggestion?: string }

const RESUME_LIMIT = 7000;

export function buildCheckPrompt(items: CheckItem[], profile: UserProfile, resumeText: string, job: { title: string; company: string }): ChatMessage[] {
    const system = [
        'You audit a job application that software filled in for the applicant. It will be SUBMITTED AUTOMATICALLY to the employer if you pass it, with no human review.',
        'For each item, decide whether the answer is correct and appropriate for THIS applicant, using ONLY the applicant profile and resume below.',
        'Flag an item (ok: false) when:',
        '- it states or implies a fact the profile/resume does not support (experience, skills, dates, numbers, employers, awards);',
        '- it answers for a degree, school, GPA or job the applicant does not have (the correct answer is N/A / not applicable);',
        '- the chosen option does not mean what the question needs, or the value is the wrong kind of thing for the field (a city in a name field, total years where the question asks about one specific skill, a GPA for the wrong degree);',
        '- it guesses about personal history, relationships, legal, medical or financial matters, or preferences the profile does not state;',
        '- it is an essay that claims feelings, history or experience the resume does not show, or names the wrong company.',
        '- applicantSaid is present and the chosen option does not mean the same thing (e.g. applicant said "No" but the option is "Do not wish to disclose" or says they DID do it);',
        'Do NOT flag: answers taken from the profile that match the question; "decline to self-identify" style answers to demographic questions; answers with source "bank" or "std" (the applicant gave those) unless the chosen option contradicts what the question asks; reasonable essay answers grounded in the resume.',
        'When you flag an item, give a short reason a person can act on, and a suggestion with the answer you believe is correct ("N/A", one of the options verbatim, or "" if only the applicant can know).',
        'Respond with JSON only: {"flags": [{"i": number, "reason": string, "suggestion": string}]} -- an empty list when everything is correct.',
    ].join('\n');
    const user = [
        `JOB: ${job.title} at ${job.company}`,
        '',
        'APPLICANT PROFILE:',
        profileFacts(profile),
        '',
        'RESUME:',
        (resumeText || '(no resume text)').slice(0, RESUME_LIMIT),
        '',
        'ANSWERS TO CHECK:',
        JSON.stringify(items.map(it => ({ i: it.i, question: it.question, ...(it.options?.length ? { options: it.options.slice(0, 40) } : {}), answer: it.answer, ...(it.applicantSaid ? { applicantSaid: it.applicantSaid } : {}), source: it.source })), null, 1),
    ].join('\n');
    return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/** Model reply -> flags. Returns null when the reply can't be read (caller fails safe). */
export function parseFlags(content: string, items: CheckItem[]): Flag[] | null {
    const json = content.match(/\{[\s\S]*\}/);
    if (!json) return null;
    try {
        const parsed = JSON.parse(json[0]);
        if (!Array.isArray(parsed.flags)) return null;
        const known = new Set(items.map(it => it.i));
        return parsed.flags
            .filter((f: unknown): f is { i: number; reason?: unknown; suggestion?: unknown } => !!f && typeof (f as { i?: unknown }).i === 'number' && known.has((f as { i: number }).i))
            .map((f: { i: number; reason?: unknown; suggestion?: unknown }) => ({
                i: f.i,
                reason: typeof f.reason === 'string' && f.reason.trim() ? f.reason.trim() : 'The checker wasn’t sure this is right.',
                suggestion: typeof f.suggestion === 'string' && f.suggestion.trim() ? f.suggestion.trim() : undefined,
            }));
    } catch {
        return null;
    }
}

export async function checkAnswers(
    items: CheckItem[],
    deps: { profile: UserProfile; resumeText: string; job: { title: string; company: string }; provider: () => LLMProvider },
): Promise<{ flags: Flag[]; checked: boolean }> {
    if (!items.length) return { flags: [], checked: true };
    let flags: Flag[] | null = null;
    try {
        const { content } = await deps.provider().complete(buildCheckPrompt(items, deps.profile, deps.resumeText, deps.job));
        flags = parseFlags(content, items);
    } catch {
        flags = null;
    }
    if (flags) return { flags, checked: true };
    // Couldn't check: don't send anything we didn't get from you or your profile.
    return {
        checked: false,
        flags: items.filter(it => it.source === 'llm' || it.source === 'site')
            .map(it => ({ i: it.i, reason: 'Couldn’t double-check this answer, so it wasn’t sent.', suggestion: it.answer })),
    };
}

// ---- Read-back ---------------------------------------------------------------------

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Does what the form now shows match what we meant to put there? Lenient on formatting
 * (phone punctuation, "Modesto, California, United States" for "Modesto, CA"), strict on
 * substance (a different option, an empty field, a different city).
 */
export function sameValue(expected: string, actual: string | null, kind: string): boolean {
    if (actual == null) return true; // couldn't read this kind of control -- nothing to compare
    const e = norm(expected), a = norm(actual);
    if (!e) return true;
    if (!a) return false;
    if (e === a) return true;
    const digits = (s: string) => s.replace(/\D/g, '');
    if (digits(expected).length >= 7 && digits(actual).endsWith(digits(expected).slice(-10))) return true;
    if (kind === 'combobox' || kind === 'text') {
        // Autocompletes expand what you typed ("Modesto, CA" -> "Modesto, California, United States").
        const first = norm(expected.split(',')[0]);
        if (first && a.startsWith(first)) return true;
    }
    if (kind === 'checkboxGroup') {
        const want = expected.split(' | ').map(norm).sort().join('|');
        const got = actual.split(' | ').map(norm).sort().join('|');
        return want === got;
    }
    return a.includes(e) || (e.length > 20 && e.includes(a) && a.length > e.length * 0.9);
}

/**
 * In-page: what each tagged control currently shows. Must be self-contained (it is
 * serialized into the page). Returns null for a control it can't read reliably.
 */
export function readFormValues(targets: Array<{ aa: string; kind: string; optionIds?: string[] }>): Record<string, string | null> {
    const out: Record<string, string | null> = {};
    const q = (aa: string): HTMLElement | null => {
        const sel = `[data-aa="${aa}"]`;
        const look = (root: Document | ShadowRoot): HTMLElement | null => {
            const hit = root.querySelector<HTMLElement>(sel);
            if (hit) return hit;
            for (const e of Array.from(root.querySelectorAll('*'))) { const inner = e.shadowRoot && look(e.shadowRoot); if (inner) return inner; }
            return null;
        };
        return look(document);
    };
    const txt = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const labelFor = (input: HTMLInputElement) => {
        if (input.id) { const l = (input.getRootNode() as Document | ShadowRoot).querySelector(`label[for="${CSS.escape(input.id)}"]`); if (l) return txt(l); }
        const w = input.closest('label'); if (w) return txt(w);
        return input.getAttribute('aria-label') ?? input.value;
    };
    for (const t of targets) {
        const el = q(t.aa);
        try {
            if (t.kind === 'text' || t.kind === 'textarea') {
                out[t.aa] = el ? (el as HTMLInputElement).value : null;
            } else if (t.kind === 'select') {
                const s = el as HTMLSelectElement | null;
                out[t.aa] = s ? txt(s.selectedOptions[0]) : null;
            } else if (t.kind === 'radio' || t.kind === 'checkboxGroup') {
                const picked = (t.optionIds ?? []).map(id => q(id) as HTMLInputElement | null).filter((i): i is HTMLInputElement => !!i && i.checked).map(labelFor);
                out[t.aa] = picked.join(' | ');
            } else if (t.kind === 'combobox') {
                if (!el) { out[t.aa] = null; continue; }
                if (!('value' in el) || el.tagName === 'BUTTON') { out[t.aa] = txt(el); continue; }
                // react-select (Greenhouse) shows the choice in a sibling "single-value" element.
                const control = el.closest('[class*="select__control"], [class*="control"]') ?? el.parentElement?.parentElement;
                const chosen = control?.querySelectorAll('[class*="single-value"], [class*="singleValue"], [class*="multi-value__label"]');
                if (chosen && chosen.length) out[t.aa] = Array.from(chosen).map(txt).join(' | ');
                else out[t.aa] = (el as HTMLInputElement).value ?? null;
            } else {
                out[t.aa] = null; // yes/no buttons and others: no reliable "selected" state to read
            }
        } catch {
            out[t.aa] = null;
        }
    }
    return out;
}
