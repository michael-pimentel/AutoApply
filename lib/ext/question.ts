import type { EeoField } from '../profile/fields';

/**
 * Canonical lookup key for a form question: lowercase, accents and punctuation
 * stripped, required/optional markers removed, whitespace collapsed. So
 * "Why do you want to work at Stripe? *" and "why do you want to work at stripe"
 * share one AnswerBank entry.
 */
export function normalizeQuestion(text: string): string {
    return text
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/\((?:required|optional)\)/g, ' ')
        .replace(/[’‘`]/g, "'")
        .replace(/[^a-z0-9' ]+/g, ' ')
        .replace(/'/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

// Order matters: "Hispanic or Latino" must resolve before the generic race pattern.
const EEO_PATTERNS: Array<[EeoField | 'otherDemographic', RegExp]> = [
    ['hispanicLatino', /\bhispanic\b|\blatin[oax]\b/i],
    ['veteranStatus', /\bveteran\b|\bmilitary (status|service)\b/i],
    ['disabilityStatus', /\bdisabilit(y|ies)\b|\bdisabled\b/i],
    ['gender', /\bgender\b|\bsex\b/i],
    // "race condition" is an engineering question, not a demographic one.
    ['race', /\brace\b(?!\s+conditions?)|\bracial\b|\bethnicity\b|\bethnic\b/i],
    ['otherDemographic', /\bsexual orientation\b|\btransgender\b|\blgbtq?\+?/i],
];

// Prompts the user must answer by hand: consent/attestation/signature boxes, and
// accommodation requests (a personal decision per application, not a stored answer).
const MANUAL_PATTERNS: Array<['consent' | 'accommodation', RegExp]> = [
    ['consent', /\bconsent\b|\bi agree\b|\bagree to\b|\backnowledge\b|\bprivacy (policy|notice)\b|\bterms (of|and)\b|\bcertify\b|\battest\b|\bgdpr\b|\bdata (processing|protection)\b|\bsignature\b|\be-?sign\b|\bby (checking|submitting|clicking)\b/i],
    ['accommodation', /\baccommodations?\b/i],
];

export type QuestionKind =
    | { kind: 'eeo'; field: EeoField | 'otherDemographic' }
    | { kind: 'manual'; reason: 'consent' | 'accommodation' }
    | { kind: 'open' };

/** Decides whether a question may be answered from the bank / LLM, or must not be. */
export function classifyQuestion(text: string): QuestionKind {
    for (const [reason, re] of MANUAL_PATTERNS) {
        if (re.test(text)) return { kind: 'manual', reason };
    }
    for (const [field, re] of EEO_PATTERNS) {
        if (re.test(text)) return { kind: 'eeo', field };
    }
    return { kind: 'open' };
}
