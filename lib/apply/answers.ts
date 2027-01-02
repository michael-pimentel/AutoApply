/**
 * Decides what to put in each form field.
 *
 * Order, most trusted first:
 *   1. Profile facts (name, email, school...) matched from the field's label/name.
 *   2. Standard questions (work authorization, sponsorship, relocation...) answered from
 *      your profile or from a one-time answer saved under a "std:" key.
 *   3. Your answer bank (answers you've typed before for the same question).
 *   4. An LLM draft grounded in your resume + profile + the job description
 *      (lib/ext/answer.ts) -- it returns "needs input" instead of inventing facts.
 *
 * Anything still unanswered on a required field becomes a NEEDS_YOU question, which
 * you answer once on the Applied page; that answer is saved and reused from then on.
 */
import type { UserProfile } from '@prisma/client';
import { answerQuestion, type AnswerDeps } from '../ext/answer';
import { classifyQuestion, normalizeQuestion } from '../ext/question';
import { US_STATES } from '../filter/location';
import { EEO_DECLINE, EEO_FIELDS } from '../profile/fields';
import type { FormField } from './extract';

export interface Resolved {
    /** Text to type / option to pick. For checkboxGroup: several options joined by " | ". */
    value?: string;
    /** For a file field: upload the resume. */
    file?: 'resume';
    /** For a single checkbox: tick it. */
    check?: boolean;
    source: 'profile' | 'std' | 'bank' | 'llm' | 'skip';
    /** Set when we couldn't answer. */
    needs?: { key: string; question: string; reason: string; options?: string[]; suggested?: string };
    /** Where your answer to this question is saved (std:* or the normalized question). */
    key?: string;
    /** Copied verbatim from a profile contact field (name, email, links): no need to re-check it. */
    trusted?: boolean;
    /** Your own answer, when it was mapped onto one of the form's options ("No" -> "No, I have not"). */
    said?: string;
}

export interface AnswerContext {
    profile: UserProfile;
    bank: Map<string, string>;
    autoAcknowledgePrivacy: boolean;
    company: string;
    llm: AnswerDeps;
    /** AutoApply has already sent you to this company before. */
    appliedBeforeHere?: boolean;
}

const STATE_NAMES: Record<string, string> = Object.fromEntries(Object.entries(US_STATES).map(([code, name]) => [code, name.replace(/\b\w/g, c => c.toUpperCase())]));
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function yes(v: string | null | undefined): boolean | null {
    if (!v) return null;
    if (/^y(es)?$/i.test(v.trim())) return true;
    if (/^no?$/i.test(v.trim())) return false;
    return null;
}

/** "Do you...?", "Are you...?" -- answered yes/no, never with a profile value. */
export function isYesNoQuestion(label: string, options?: string[]): boolean {
    if (/^\s*(do|does|are|is|have|has|will|would|can|could|did|were|was|should)\b/i.test(label)) return true;
    if (options?.length && options.length <= 3 && options.some(o => /^\s*yes\b/i.test(o)) && options.some(o => /^\s*no\b/i.test(o))) return true;
    return false;
}

/**
 * Profile facts keyed by what a label usually looks like. First match wins. Returns the
 * value and whether it's a verbatim contact field (safe to submit without re-checking).
 */
export function profileAnswer(label: string, f: FormField, p: UserProfile): { value: string; trusted: boolean } | null {
    // Faire: "Please select your current state of residence. Select “Not in the US” if..."
    if (/\b(current )?state of residence\b|which (us )?state do you (currently )?(live|reside)/i.test(label) && !isYesNoQuestion(label, f.options)) return p.state ? { value: p.state, trusted: false } : null;
    // Long labels are real questions ("rank these roles: ...mobile..."), not contact fields.
    if (label.length > 70) return null;
    // "Did you attend college?" / "Are you located in the Bay Area?" are yes/no questions,
    // not requests for the school's name or your city.
    if (isYesNoQuestion(label, f.options)) return null;
    const l = `${label} ${f.name ?? ''} ${f.id ?? ''}`.toLowerCase();
    const full = [p.firstName, p.lastName].filter(Boolean).join(' ');
    // [pattern, value, trusted]
    const rules: Array<[RegExp, string | null | undefined, boolean]> = [
        [/preferred (first )?name|nickname/, p.preferredName || p.firstName, true],
        [/first[\s_-]?name|given name|\bfname\b/, p.firstName, true],
        [/last[\s_-]?name|family name|surname|\blname\b/, p.lastName, true],
        [/^\s*(full )?name\b|\bfull name\b|legal name|_systemfield_name|^name\s*\*?$/, full, true],
        [/e-?mail/, p.email, true],
        [/extension|\bext\b/, null, false],
        [/phone (device )?type|type of phone/, 'Mobile', false],
        [/country (phone )?code|phone.{0,12}country|dial(ling)? code/, p.phoneCountryCode && f.kind === 'text' ? p.phoneCountryCode : p.country, false],
        [/phone|mobile|telephone/, p.phone, true],
        [/linkedin/, p.linkedin, true],
        [/github/, p.github, true],
        [/portfolio|personal (web)?site|^website|\bwebsite\b|blog|other (url|link|website)/, p.portfolio, true],
        [/twitter|\bx\.com\b/, p.twitterUrl, true],
        [/^(city|town)( or town)?\s*[*✱]?\s*(city|town|address.*)?$/, p.city || p.location, false],
        [/^(current )?location|city.*state|where are you (located|based)|current city|location \(city\)|candidate-location|^city\b/, p.location, false],
        [/\bzip|postal code/, p.postalCode, false],
        [/^state\b|state\/province/, p.state, false],
        [/^country\b|country of residence/, p.country, false],
        [/highest (level of )?education|education level|level of education|highest degree/, p.degree, false],
        [/^(name of )?(school|university|college|institution)( name)?\b|^education\b|which (school|university|college)|(school|university|college) (name|attended)/, p.university, false],
        [/^degree\b|degree (type|earned|obtained)|^type of degree|what (degree|is your degree)/, p.degree, false],
        [/^(discipline|major|field of study|area of study)\b|what (is|was) your (major|field of study)/, p.major, false],
        [/^(cumulative |overall |undergraduate |undergrad |bachelor'?s? )?(gpa|grade point average)\b|what (is|was) your (cumulative |overall |undergraduate )?gpa/, p.gpa, false],
        [/graduation year|grad(uation)? year|year of graduation|expected graduation.*year|class of/, p.graduationYear, false],
        [/graduation month/, p.graduationMonth, false],
        [/(graduation|grad) date|when did you graduate|expected graduation|completion date/, p.graduationMonth && p.graduationYear ? `${p.graduationMonth} ${p.graduationYear}` : null, false],
        [/^(current|most recent) (company|employer)|^(company|employer)( name)?\s*$/, p.currentCompany, false],
        [/^(current|most recent) (title|role|position)|^job title\s*$/, p.currentTitle, false],
        // Total experience only -- "years of Python experience" is a different question.
        [/^(total )?years of (professional |work |relevant |industry )?experience\s*$|how many years of (professional |work |industry )?experience do you have\s*\??$/, p.yearsOfExperience, false],
        [/pronoun/, p.pronouns, false],
        [/desired (salary|compensation)|salary expectation|expected (salary|compensation)|compensation expectation/, p.desiredSalary, false],
    ];
    for (const [re, value, trusted] of rules) if (re.test(l)) return value ? { value, trusted } : null;
    return null;
}

// ---- Degree level -------------------------------------------------------------------

export type DegreeLevel = 'highschool' | 'associate' | 'bachelor' | 'master' | 'doctorate' | 'professional';

/** Which degree level a question is about, if it names one. Only looks at education-ish questions. */
export function degreeLevelOf(label: string): DegreeLevel | null {
    const l = label.toLowerCase();
    if (!/\bgpa\b|grade point|school|universit|college|institution|major|field of study|discipline|degree|graduat|program|studies|diploma/.test(l)) return null;
    if (/\b(doctorate|doctoral|ph\.?\s?d|d\.?phil)\b/.test(l)) return 'doctorate';
    if (/\b(law school|medical school|j\.d\.|m\.d\.|juris doctor)\b/.test(l)) return 'professional';
    if (/\b(master'?s?|mba|m\.s\.|m\.eng|m\.a\.|post-?graduate|grad school|graduate (school|degree|program|gpa|studies|level|coursework))\b|\bgpa\W+\(?graduate\b|\(graduate\)/.test(l)) return 'master';
    if (/\bassociate'?s? (degree|of)\b/.test(l)) return 'associate';
    if (/\b(high school|secondary school|ged)\b/.test(l)) return 'highschool';
    if (/\b(bachelor'?s?|undergrad(uate)?|b\.s\.|b\.a\.)\b/.test(l)) return 'bachelor';
    return null;
}

/** Your highest degree, from the profile ("Bachelor of Science" -> bachelor). */
export function heldLevel(p: UserProfile): DegreeLevel | null {
    const d = `${p.degree ?? ''}`.toLowerCase();
    if (!d) return null;
    if (/doctor|ph\.?d/.test(d)) return 'doctorate';
    if (/master|mba|\bm\.?s\b|m\.?eng/.test(d)) return 'master';
    if (/bachelor|\bb\.?s\b|\bb\.?a\b/.test(d)) return 'bachelor';
    if (/associate/.test(d)) return 'associate';
    return null;
}

const RANK: Record<DegreeLevel, number> = { highschool: 0, associate: 1, bachelor: 2, master: 3, doctorate: 4, professional: 4 };

const NA_OPTION = /\bn\/a\b|not applicable|does not apply|^\s*none\b|^\s*no (graduate|degree|gpa)|i (do not|don'?t) have|not (yet )?(started|enrolled|pursuing)/i;

/**
 * value: the answer (`derived` = worked out from other answers, so a correction belongs to this
 * wording only). needs: a one-time answer we don't have yet. ask: unclear, leave it to the user.
 */
type StandardAnswer = { value: string; derived?: boolean } | { needs: string } | { ask: string };

const OTHER_COUNTRY = /\b(canada|canadian|mexico|uk|united kingdom|england|ireland|europe|european|eu|germany|france|spain|netherlands|poland|switzerland|sweden|israel|india|singapore|japan|china|hong kong|australia|new zealand|brazil)\b/;

/**
 * Work authorization and sponsorship. "Will you need sponsorship?" and "Can you work without
 * sponsorship?" have opposite answers and a wrong one gets you rejected, so only wording that is
 * clearly one or the other is answered.
 */
function workAuthAnswer(label: string, p: UserProfile, std: (key: string) => string | undefined): StandardAnswer | null {
    const l = label.toLowerCase().replace(/\bu\.\s?s\.(\s?a\.)?/g, 'us').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ');
    const sponsorship = /\bsponsor|\bvisas?\b|\bh-?1-?b\b/.test(l);
    const authorization = /\b(authori[sz]ed|eligible|permitted|allowed) to (\w+ )?work|(work|employment) authori[sz]ation|authori[sz]ation to work|right to work|employment eligibility/.test(l);
    if (!sponsorship && !authorization) return null;
    if (OTHER_COUNTRY.test(l)) return { ask: 'This asks about working in another country' };

    const permanent = /citizen|permanent resident|green card/i.test(p.workAuthorization ?? '');
    const authorized = permanent ? 'Yes' : std('authorized_to_work_us');
    const needsSponsor = p.requireSponsorship ?? std('require_sponsorship');
    const unclear = { ask: 'The wording on work authorization is unclear, so this one is yours' };

    if (!sponsorship) {
        if (/\bnot (\w+ )?(authori[sz]ed|eligible|permitted|allowed)|n't (\w+ )?(authori[sz]ed|eligible|permitted|allowed)/.test(l)) return unclear;
        if (/any (us )?employer|unrestricted|without restriction/.test(l) && !permanent) return unclear;
        return authorized ? { value: authorized } : { needs: 'authorized_to_work_us' };
    }

    // "Should you require sponsorship, note which visa": nothing to note when you don't.
    if (/^(if|should) (you|so|yes)\b/.test(l)) return needsSponsor === 'No' ? { value: 'N/A', derived: true } : { ask: 'Only applies if you need sponsorship' };

    const WITHOUT = /\bwithout\b[^?.]{0,90}?(sponsor\w*|\bvisas?\b|\bh-?1-?b\b)|(\bnot|n't)(,? \w+){0,7},? (need|require)\w*[^?.]{0,70}?(sponsor\w*|\bvisas?\b|\bh-?1-?b\b)/;
    const without = WITHOUT.test(l);
    const rest = l.replace(WITHOUT, ' ');
    const asksNeed = /\b(need|requir|seek|request)\w*[^?.]{0,90}(\bsponsor|\bvisa|\bh-?1-?b)|\bsponsor\w*[^?.]{0,50}\b(need|requir|necessary)/.test(rest);
    const asksAuthorized = /\bare you\b[^?]{0,50}\b(authori[sz]ed|eligible|permitted|allowed)|\bdo you\b[^?]{0,40}\b(authori[sz]ation|right to work)/.test(l);

    // "whether or not you need", "will you or will you not", or a "not" we didn't account for.
    if (/\bor (\w+ ){0,2}not\b/.test(l) || (!without && /(\bnot\b|n't)[^?.]*\b(need|requir)/.test(rest))) return unclear;
    if (without && !asksNeed && !/^if\b/.test(l)) {
        if (needsSponsor === 'Yes') return { value: 'No', derived: true };
        if (needsSponsor === 'No' && authorized) return { value: authorized, derived: true };
        return { ask: 'Set work authorization and sponsorship on your Profile and this fills itself in' };
    }
    if (asksNeed && !without && !asksAuthorized) return needsSponsor ? { value: needsSponsor } : { needs: 'require_sponsorship' };
    return unclear;
}

/** Standard yes/no-style questions. Returns a canonical answer, or a needs-key when unknown. */
function standardAnswer(label: string, p: UserProfile, bank: Map<string, string>, appliedBeforeHere = false): StandardAnswer | null {
    const l = label.toLowerCase();
    const std = (key: string) => bank.get(`std:${key}`);

    const work = workAuthAnswer(label, p, std);
    if (work) return work;
    if (/18 years|over (the age of )?18|at least 18|legal age/.test(l)) {
        const v = p.over18 ?? std('over_18');
        return v ? { value: v } : { needs: 'over_18' };
    }
    if (/relocat/.test(l)) {
        const v = p.willingToRelocate ?? std('willing_to_relocate');
        return v ? { value: v } : { needs: 'willing_to_relocate' };
    }
    if (/(previously|ever|currently|formerly) (been )?(employed|worked)|worked (for|at) .* before|former employee|current employee|employment history with|\b\w+ (& \w+ )?employment history$/.test(l)) {
        const v = std('previously_employed_here');
        return v ? { value: v } : { needs: 'previously_employed_here' };
    }
    if (/security clearance|active clearance|clearance level/.test(l)) {
        const v = p.securityClearance ?? std('security_clearance');
        return v ? { value: v } : { needs: 'security_clearance' };
    }
    if (/(in[- ]?office|on[- ]?site|onsite|hybrid).*(days|week|able|willing|comfortable)|commute|able to work (in|from) (the|our) office/.test(l)) {
        const v = std('willing_onsite_hybrid');
        return v ? { value: v } : { needs: 'willing_onsite_hybrid' };
    }
    if (/(earliest|available|availability).*(start|begin)|start date|when can you start/.test(l)) {
        if (p.earliestStartDate) {
            const d = p.earliestStartDate;
            return { value: `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}` };
        }
        const v = std('earliest_start');
        return v ? { value: v } : { needs: 'earliest_start' };
    }
    if (/currently (enrolled|a student|pursuing)|enrolled in (a|an)|returning to school|pursuing a (bachelor|degree)/.test(l)) {
        // Factual: graduated June 2026 per the resume/profile.
        if (p.graduationYear && Number(p.graduationYear) <= new Date().getFullYear()) {
            const gradMonth = MONTH_NAMES.indexOf(p.graduationMonth ?? '');
            const gradDate = new Date(Number(p.graduationYear), gradMonth >= 0 ? gradMonth : 5, 28);
            if (gradDate.getTime() < Date.now()) return { value: 'No' };
        }
        return null;
    }
    const status = p.workAuthorization ?? '';
    if (/^are you (currently )?an? (us|u\.s\.?|united states|american) (citizen|person|national)\b/.test(l) && !/\b(not|dual|other)\b/.test(l)) {
        const residentsCount = /permanent resident|green card|lawful resident|\bperson\b/.test(l);
        if (status === 'US Citizen' || (status === 'US Permanent Resident' && residentsCount)) return { value: 'Yes', derived: true };
        return { ask: 'Your profile doesn\u2019t settle this one' };
    }
    if (/citizenship( status)?|are you a (u\.?s\.? )?citizen|us person|u\.s\. person/.test(l)) {
        const v = std('citizenship_status') ?? (p.workAuthorization && /citizen|permanent resident/i.test(p.workAuthorization) ? p.workAuthorization : null);
        return v ? { value: v } : { needs: 'citizenship_status' };
    }
    if (/criminal|convicted|felony/.test(l)) {
        const v = std('criminal_history');
        return v ? { value: v } : { needs: 'criminal_history' };
    }
    if (/non-?compete|restrictive covenant/.test(l)) {
        const v = std('non_compete');
        return v ? { value: v } : { needs: 'non_compete' };
    }
    // Personal history the resume can't answer: always yours to say, asked once.
    if (/terminat|fired|dismissed|asked to resign|discharged|let go from/.test(l)) {
        const v = std('terminated_before');
        return v ? { value: v } : { needs: 'terminated_before' };
    }
    if (/related to|relatives?\b|family member|immediate family|relationship (to|with) (any|an|a current)/.test(l)) {
        const v = std('relatives_at_company');
        return v ? { value: v } : { needs: 'relatives_at_company' };
    }
    if (/were you referred|referred (you|by)|employee referral|referral from|know (anyone|someone) (who works|at|currently)|friends? (who work|at the company)/.test(l)) {
        const v = std('referred_by_employee');
        return v ? { value: v } : { needs: 'referred_by_employee' };
    }
    if (/background (check|screen|investigation)|drug (test|screen)/.test(l)) {
        const v = std('background_check_ok');
        return v ? { value: v } : { needs: 'background_check_ok' };
    }
    if (/conflict of interest|government official|politically exposed|financial interest in/.test(l)) {
        const v = std('conflict_of_interest');
        return v ? { value: v } : { needs: 'conflict_of_interest' };
    }
    if (/(previously|ever|already|before) (applied|submitted an application)|applied (to|with|at) .* (before|previously)/.test(l)) {
        // AutoApply's own records win; otherwise your default for companies it hasn't seen.
        if (appliedBeforeHere) return { value: 'Yes' };
        const v = std('previously_applied_here');
        return v ? { value: v } : { needs: 'previously_applied_here' };
    }
    if (/how did you (hear|find|learn|come across)|referr?al source|source of (application|referral)|where did you (hear|find|see)|how were you referred/.test(l)) {
        const v = std('how_heard');
        return v ? { value: v } : { needs: 'how_heard' };
    }
    return null;
}

const STD_PROMPTS: Record<string, string> = {
    require_sponsorship: 'Will you now or in the future require visa sponsorship to work in the US?',
    authorized_to_work_us: 'Are you legally authorized to work in the United States?',
    over_18: 'Are you at least 18 years old?',
    willing_to_relocate: 'Are you willing to relocate?',
    previously_employed_here: 'Have you previously worked for the company you are applying to? (Default answer for all companies)',
    security_clearance: 'Do you hold an active security clearance? If so, which?',
    willing_onsite_hybrid: 'Are you willing to work onsite / hybrid in the office?',
    earliest_start: 'When is the earliest you can start? (e.g. "Immediately" or "January 5, 2027")',
    essential_functions: 'Can you perform the essential functions of the job, with or without reasonable accommodation?',
    accommodation_needed: 'Do you need a reasonable accommodation to complete the application or interview process?',
    citizenship_status: 'Citizenship status (e.g. "U.S. Citizen", "Lawful Permanent Resident")',
    criminal_history: 'Have you ever been convicted of a felony? (Answered as asked on the form)',
    non_compete: 'Are you bound by a non-compete or similar agreement?',
    terminated_before: 'Have you ever been terminated (fired) or asked to resign from a job?',
    relatives_at_company: 'Are you related to anyone who works at the companies you apply to? (Default answer for all companies)',
    referred_by_employee: 'Were you referred by someone who works at the company? (Default answer for all companies)',
    background_check_ok: 'Are you willing to undergo a background check and drug screening?',
    conflict_of_interest: 'Do you have any conflict of interest, or a close relationship with a government official?',
    previously_applied_here: 'Have you applied to the company before? (Default for companies AutoApply hasn\u2019t sent you to yet)',
    how_heard: 'How do you usually find these jobs? AutoApply picks the closest option on each form (e.g. "Job board", "LinkedIn", "Online search")',
};

/** One-time answers you type in your own words; each form's options get matched to them later. */
const STD_FREE_TEXT = new Set(['how_heard', 'earliest_start', 'citizenship_status', 'security_clearance']);

/** Picks the option that best matches an answer ("Yes" -> "Yes, I am authorized..."). */
export function matchOption(answer: string, rawOptions: string[]): string | null {
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    // Separator / placeholder entries ("-----", "Select...") match nothing.
    const options = rawOptions.filter(o => norm(o) && !/^(select|choose|please select)\b/i.test(o.trim()));
    const a = norm(answer);
    if (!a) return null;
    const exact = options.find(o => norm(o) === a);
    if (exact) return exact;
    // "CA" and "California", "United States" and "United States of America" are the same place.
    const same = a === 'united states' ? ['united states of america', 'usa', 'us'] : [STATE_NAMES[a.toUpperCase()]?.toLowerCase(), Object.keys(STATE_NAMES).find(k => STATE_NAMES[k].toLowerCase() === a)?.toLowerCase()];
    const alias = options.find(o => same.includes(norm(o.replace(/\s*\(?\+\d[\d\s-]*\)?$/, ''))));
    if (alias) return alias;
    // Phone-country lists: "United States+1".
    const withCode = options.find(o => norm(o.replace(/\s*\+\d[\d\s-]*$/, '')) === a);
    if (withCode) return withCode;
    const yesNo = yes(answer);
    if (yesNo !== null) {
        // Only an option that itself starts with Yes/No -- never "Do not wish..." for "No".
        const pref = options.filter(o => (yesNo ? /^\s*yes\b/i : /^\s*no\b/i).test(o));
        // "Yes, with sponsorship" / "Yes, without": a plain Yes can't tell them apart.
        return pref.length === 1 ? pref[0] : null;
    }
    if (/decline|prefer not|don.?t wish|do not wish|not to (say|answer|disclose)|self-identify/i.test(answer)) {
        const d = options.find(o => /decline|prefer not|don.?t wish|do not wish|not to (say|answer|disclose)|choose not/i.test(o));
        if (d) return d;
    }
    // Whole words only: "no" must not match inside "another" or "not".
    const padded = (s: string) => ` ${norm(s)} `;
    const starts = options.filter(o => padded(o).startsWith(` ${a} `) || (norm(o).length >= 3 && ` ${a} `.startsWith(padded(o))));
    if (starts.length === 1) return starts[0];
    const contains = options.filter(o => padded(o).includes(` ${a} `) || (norm(o).length >= 4 && ` ${a} `.includes(padded(o))));
    if (contains.length === 1) return contains[0];
    // Last resort: a distinctive word ("Bachelor of Science" -> "Bachelor's Degree").
    for (const word of a.split(' ').filter(w => w.length >= 5)) {
        const hits = options.filter(o => norm(o).split(' ').some(w => w.startsWith(word) || word.startsWith(w) && w.length >= 5));
        if (hits.length === 1) return hits[0];
    }
    return null;
}

/** Bank key for an answer that applies to one company's form only. */
export function companyKey(normalizedQuestion: string, company: string): string {
    return `${normalizedQuestion}@@${company.toLowerCase().trim()}`;
}

function stripLabel(label: string): string {
    return label.replace(/\s*[*✱]\s*$/, '').replace(/\(required\)/i, '').trim();
}

export async function resolveField(f: FormField, ctx: AnswerContext): Promise<Resolved> {
    const label = stripLabel(f.label);
    const p = ctx.profile;
    const lower = `${label} ${f.name ?? ''} ${f.id ?? ''}`.toLowerCase();
    const need = (reason: string, key = normalizeQuestion(label), question = label): Resolved =>
        ({ source: 'skip', needs: { key, question, reason, options: f.options } });
    /** Our answer -> one of the form's options; if none matches, let the LLM map it. */
    const pick = async (value: string, source: Resolved['source']): Promise<Resolved> => {
        const said = (r: Resolved): Resolved => (r.value && r.value !== value ? { ...r, said: value } : r);
        const r = withOptions(value, f, source, need);
        if (!r.needs || !f.options?.length) return said(r);
        try {
            const hint = `${label}
(The applicant's answer is "${value}". Choose the option that means the same thing. If none does, set needsInput.)`;
            const res = await answerQuestion({ question: hint, fieldType: f.kind === 'checkboxGroup' ? 'checkbox' : 'select', options: f.options, strict: true }, { ...ctx.llm, findBankAnswer: async () => null });
            if (res.answer) return said(withOptions(res.answer, f, source, need));
        } catch { /* fall through */ }
        return r;
    };

    if (f.kind === 'file') {
        if (/resume|cv\b|curriculum/i.test(lower) || (!/cover/i.test(lower) && !f.label)) return { file: 'resume', source: 'profile' };
        if (/cover/i.test(lower)) return f.required ? need('Cover letter upload required') : { source: 'skip' };
        return f.required ? need('File upload required') : { source: 'skip' };
    }

    // You corrected this exact question for this company before: that wins over everything.
    const override = ctx.bank.get(companyKey(normalizeQuestion(label), ctx.company));
    if (override != null) {
        if (f.kind === 'checkbox') return /^(y|yes|true|checked|1)$/i.test(override.trim()) ? { check: true, source: 'bank' } : { source: 'skip' };
        return { ...withOptions(override, f, 'bank', need), key: companyKey(normalizeQuestion(label), ctx.company) };
    }

    const kind = classifyQuestion(label);
    if (kind.kind === 'manual') {
        if (kind.reason === 'consent' && ctx.autoAcknowledgePrivacy && (f.kind === 'checkbox' || f.kind === 'checkboxGroup' || f.kind === 'radio' || f.kind === 'yesno' || f.kind === 'select' || f.kind === 'combobox')) {
            if (f.kind === 'checkbox') return { check: true, source: 'std' };
            const opt = f.options?.find(o => /\b(yes|i agree|agree|acknowledge|accept|confirm)\b/i.test(o));
            if (opt) return { value: opt, source: 'std' };
        }
        if (kind.reason === 'accommodation') {
            // "Can you perform the essential functions..." and "Do you need an accommodation?"
            // have opposite answers -- never guess; use your one-time answer.
            const key = /essential functions|perform (the|all)/i.test(label) ? 'essential_functions' : 'accommodation_needed';
            const v = ctx.bank.get(`std:${key}`);
            if (v) return pick(v, 'std');
            return f.required ? need('One-time answer needed', `std:${key}`, STD_PROMPTS[key]) : { source: 'skip' };
        }
        return f.required ? need(kind.reason === 'consent' ? 'Consent / acknowledgment box' : 'Accommodation question') : { source: 'skip' };
    }

    if (kind.kind === 'eeo') {
        const stored = kind.field === 'otherDemographic' ? EEO_DECLINE : (p[kind.field] ?? EEO_DECLINE);
        const allowed: readonly string[] = kind.field === 'otherDemographic' ? [EEO_DECLINE] : EEO_FIELDS[kind.field];
        const answer = allowed.includes(stored) ? stored : EEO_DECLINE;
        if (f.options?.length) {
            // "I am not a protected veteran" on a form that only offers Yes and No.
            const opt = matchOption(answer, f.options) ?? (kind.field === 'veteranStatus' || kind.field === 'disabilityStatus' ? matchOption(/\b(not|no|don.?t)\b/i.test(answer) ? 'No' : 'Yes', answer === EEO_DECLINE ? [] : f.options) : null);
            if (opt) return { value: opt, source: 'profile' };
            return f.required ? need('No matching self-ID option') : { source: 'skip' };
        }
        return f.kind === 'combobox' ? { value: answer, source: 'profile' } : { value: answer, source: 'profile' };
    }

    // Single non-consent checkbox ("I'd like to receive updates") -- leave it alone unless required.
    if (f.kind === 'checkbox') return f.required ? need('Required checkbox') : { source: 'skip' };

    // Specific yes/no questions first: "currently enrolled in a degree program?" must not
    // be caught by the broad profile "degree" match below.
    const std = standardAnswer(label, p, ctx.bank, ctx.appliedBeforeHere);
    if (std && ('ask' in std || ('value' in std && std.derived))) {
        const key = normalizeQuestion(label);
        const saved = ctx.bank.get(key);
        if (saved) return { ...(await pick(saved, 'bank')), key };
        if ('value' in std) return { ...(await pick(std.value, 'std')), key };
        return f.required || f.kind === 'yesno' || f.kind === 'radio' ? need(std.ask, key) : { source: 'skip' };
    }
    if (std && 'value' in std) return { ...(await pick(std.value, 'std')), key: `std:${stdKeyOf(label, p, ctx)}` };
    if (std && 'needs' in std) {
        if (!(f.required || f.kind === 'yesno' || f.kind === 'radio')) return { source: 'skip' };
        const r = need('One-time answer needed', `std:${std.needs}`, STD_PROMPTS[std.needs] ?? label);
        // Saved for every company, so don't offer one company's own choices ("ESRT Career Site").
        if (STD_FREE_TEXT.has(std.needs) && r.needs) delete r.needs.options;
        return r;
    }

    // Your own saved answer for this exact question beats anything inferred below.
    const bankKey = normalizeQuestion(label);
    const bank = ctx.bank.get(bankKey);
    if (bank) return { ...(await pick(bank, 'bank')), key: bankKey };

    // A question about a degree level you don't have ("Doctorate GPA", "Master's school").
    const level = degreeLevelOf(label);
    const held = heldLevel(p);
    if (level && held && level !== held && level !== 'highschool') {
        if (RANK[level] > RANK[held] || level === 'associate') {
            if (isYesNoQuestion(label, f.options) && level !== 'associate') return pick('No', 'profile');
            const na = f.options?.find(o => NA_OPTION.test(o));
            if (na) return { value: na, source: 'profile', key: bankKey };
            if (!f.options?.length && (f.kind === 'text' || f.kind === 'textarea' || f.kind === 'combobox')) return { value: 'N/A', source: 'profile', key: bankKey };
            return f.required
                ? need(`This asks about a ${level === 'master' ? 'graduate' : level} degree, which isn't on your profile, and there's no "N/A" choice`, bankKey)
                : { source: 'skip' };
        }
    }
    if (level === 'highschool') return f.required ? need('High-school details aren\u2019t on your profile', bankKey) : { source: 'skip' };

    const prof = profileAnswer(label, f, p);
    if (prof) return { ...(await pick(prof.value, 'profile')), trusted: prof.trusted && !f.options?.length, key: bankKey };

    // Nothing we know. Optional free-text boxes stay empty; optional choices too.
    if (!f.required && f.kind !== 'textarea') return { source: 'skip' };
    if (!label) return f.required ? need('Unlabeled required field') : { source: 'skip' };

    const fieldType = f.kind === 'textarea' ? 'textarea' : f.kind === 'text' || f.kind === 'combobox' ? 'text' : f.kind === 'checkboxGroup' ? 'checkbox' : f.kind === 'yesno' ? 'radio' : f.kind;
    if (!f.required && f.kind === 'textarea' && !/why|interest|tell us|describe|cover letter|anything else/i.test(label)) return { source: 'skip' };
    try {
        const result = await answerQuestion({ question: label, fieldType: fieldType as never, options: f.options, maxLength: f.maxLength, strict: true }, ctx.llm);
        if (result.answer) return { ...withOptions(result.answer, f, result.source === 'bank' ? 'bank' : 'llm', need), key: bankKey };
    } catch (err) {
        return f.required ? need(`AI draft failed: ${err instanceof Error ? err.message : err}`) : { source: 'skip' };
    }
    return f.required ? need('Needs a fact not on your resume or profile') : { source: 'skip' };
}

/** The std:* key a matched standard question is stored under (for "change this answer"). */
function stdKeyOf(label: string, p: UserProfile, ctx: AnswerContext): string {
    const probe = standardAnswer(label, p, new Map(), ctx.appliedBeforeHere);
    return probe && 'needs' in probe ? probe.needs : normalizeQuestion(label);
}

function withOptions(value: string, f: FormField, source: Resolved['source'], need: (r: string) => Resolved): Resolved {
    if (!f.options?.length) return { value, source };
    if (f.kind === 'checkboxGroup') {
        const picks = value.split(/\s*[|;,]\s*/).map(v => matchOption(v, f.options!)).filter((o): o is string => !!o);
        return picks.length ? { value: picks.join(' | '), source } : f.required ? need(`No option matches "${value}"`) : { source: 'skip' };
    }
    const opt = matchOption(value, f.options);
    return opt ? { value: opt, source } : f.required ? need(`No option matches "${value}"`) : { source: 'skip' };
}
