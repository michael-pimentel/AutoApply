import type { UserProfile } from '@prisma/client';
import type { ChatMessage, LLMProvider } from '../llm/providers';
import { EEO_DECLINE, EEO_FIELDS, TEXT_FIELDS } from '../profile/fields';
import { classifyQuestion, normalizeQuestion } from './question';
import type { ResolvedJob } from './resolve-job';

export type FieldType = 'text' | 'textarea' | 'select' | 'radio' | 'checkbox';

export interface AnswerRequest {
    question: string;
    fieldType?: FieldType;
    /** For select/radio/checkbox: the option labels exactly as shown on the form. */
    options?: string[];
    maxLength?: number;
    /**
     * The auto-applier: nobody reviews the answer before it's submitted. Personal facts
     * the resume doesn't state must come back as needsInput, and a reply that isn't the
     * requested JSON is treated as "ask the user", never as an answer.
     */
    strict?: boolean;
}

export type AnswerResult =
    /** Voluntary self-ID: straight from the stored profile value, never the LLM. */
    | { source: 'profile'; answer: string; field: string }
    /** Consent/attestation/accommodation: left for the user to answer by hand. */
    | { source: 'skip'; answer: null; reason: 'consent' | 'accommodation' }
    | { source: 'bank'; answer: string; updatedAt: string }
    /** An unreviewed draft. answer is null when the model couldn't answer from the facts it was given. */
    | { source: 'llm'; answer: string | null; reason?: 'needs-input' | 'no-valid-option' };

export interface AnswerDeps {
    findBankAnswer(normalizedKey: string): Promise<{ answer: string; updatedAt: Date } | null>;
    loadProfile(): Promise<UserProfile | null>;
    loadResumeText(): Promise<string>;
    job: ResolvedJob | null;
    provider: () => LLMProvider;
}

const RESUME_CHAR_LIMIT = 6000;
const JOB_CHAR_LIMIT = 6000;

/** Profile facts the model may use. EEO fields are deliberately excluded -- they never leave for the LLM. */
export function profileFacts(profile: UserProfile | null): string {
    if (!profile) return '(no profile saved)';
    const lines: string[] = [];
    for (const field of TEXT_FIELDS) {
        const value = profile[field];
        if (value) lines.push(`${field}: ${value}`);
    }
    if (profile.earliestStartDate) lines.push(`earliestStartDate: ${profile.earliestStartDate.toISOString().slice(0, 10)}`);
    // Spell out enrollment status so drafts don't say "I am a student" after graduation.
    if (profile.graduationYear) {
        const month = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
            .indexOf((profile.graduationMonth ?? '').toLowerCase());
        const grad = new Date(Number(profile.graduationYear), month >= 0 ? month : 5, 28);
        lines.push(grad.getTime() < Date.now()
            ? `educationStatus: graduated ${profile.graduationMonth ?? ''} ${profile.graduationYear} -- NOT currently a student. Refer to the degree in the past tense.`
            : `educationStatus: current student, expected graduation ${profile.graduationMonth ?? ''} ${profile.graduationYear}`);
    }
    return lines.length ? lines.join('\n') : '(profile is empty)';
}

export function buildAnswerPrompt(
    req: AnswerRequest,
    ctx: { profile: UserProfile | null; resumeText: string; job: ResolvedJob | null }
): ChatMessage[] {
    const hasOptions = !!req.options?.length;
    const rules = [
        req.strict
            ? 'You answer job application questions for the applicant. Your answer is submitted automatically, with NO human review, so a wrong answer goes straight to the employer.'
            : 'You draft answers to job application questions for the applicant. The applicant reviews every answer before submitting.',
        'Use ONLY facts from the applicant profile, resume, and job description below. Never invent employers, projects, dates, numbers, skills, or experience.',
        'If answering requires a fact that is not provided (a specific date, an ID, a reference, a personal preference not stated), set "needsInput" to true and "answer" to "".',
        'Motivation questions ("Why this company?", "Why are you interested in this role?") are NOT missing facts: answer them from the job description and the applicant resume (skills, projects, experience that match the role). Do not claim feelings or history the resume does not support.',
        ...(req.strict ? [
            `Yes/no or factual questions about the applicant's personal history, relationships, legal or medical matters, finances, preferences, availability, or anything else the profile and resume do not state explicitly: set "needsInput" to true. Never assume "No" for these.`,
            'Questions about a degree, school, GPA, employer, or job the applicant does not have: the answer is "N/A" (or the option meaning not applicable). If there is no such option, set "needsInput" to true.',
            'Questions about experience with a specific skill or tool: answer only from what the resume shows. If the resume does not mention it, set "needsInput" to true rather than guessing.',
        ] : []),
        'Write in the first person, in a plain professional tone. No placeholders like [Company] -- use the real company name if it is given, otherwise avoid naming it.',
    ];
    if (hasOptions) {
        rules.push(`The answer MUST be exactly one of these options, copied verbatim: ${JSON.stringify(req.options)}.`);
    } else if (req.fieldType === 'textarea') {
        rules.push('Answer in 2-5 sentences unless the question asks for more or less.');
    } else {
        rules.push('Answer briefly: a short phrase or one sentence.');
    }
    if (req.maxLength) rules.push(`Keep the answer under ${req.maxLength} characters.`);
    rules.push('Respond with JSON only: {"answer": string, "needsInput": boolean}');

    const job = ctx.job
        ? `Company: ${ctx.job.companyName}\nTitle: ${ctx.job.title}\n\n${(ctx.job.descriptionText ?? '').slice(0, JOB_CHAR_LIMIT)}`
        : '(job description not available)';

    return [
        { role: 'system', content: rules.join('\n') },
        {
            role: 'user',
            content: [
                `APPLICANT PROFILE\n${profileFacts(ctx.profile)}`,
                `RESUME\n${ctx.resumeText ? ctx.resumeText.slice(0, RESUME_CHAR_LIMIT) : '(no resume on file)'}`,
                `JOB\n${job}`,
                `QUESTION\n${req.question}`,
            ].join('\n\n'),
        },
    ];
}

function matchOption(answer: string, options: string[]): string | null {
    const norm = (s: string) => s.trim().toLowerCase();
    const exact = options.find(o => norm(o) === norm(answer));
    if (exact) return exact;
    const contained = options.filter(o => norm(answer).includes(norm(o)) || norm(o).includes(norm(answer)));
    return contained.length === 1 ? contained[0] : null;
}

function truncate(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text;
    const cut = text.slice(0, maxLength);
    const sentence = cut.lastIndexOf('. ');
    // End on a full sentence when that keeps at least half the allowed length.
    if (sentence >= maxLength * 0.5) return cut.slice(0, sentence + 1);
    const word = cut.lastIndexOf(' ');
    return (word > 0 ? cut.slice(0, word) : cut).trimEnd();
}

/** Model output -> the draft to show, enforcing the option list and length limit. */
export function parseDraft(content: string, req: AnswerRequest): Extract<AnswerResult, { source: 'llm' }> {
    let answer = '';
    let needsInput = false;
    const json = content.match(/\{[\s\S]*\}/);
    try {
        const parsed = JSON.parse(json ? json[0] : content);
        answer = typeof parsed.answer === 'string' ? parsed.answer.trim() : '';
        needsInput = parsed.needsInput === true;
    } catch {
        if (req.strict) return { source: 'llm', answer: null, reason: 'needs-input' };
        answer = content.trim().replace(/^"|"$/g, '');
    }

    if (needsInput || !answer) return { source: 'llm', answer: null, reason: 'needs-input' };

    if (req.options?.length) {
        const option = matchOption(answer, req.options);
        return option ? { source: 'llm', answer: option } : { source: 'llm', answer: null, reason: 'no-valid-option' };
    }
    return { source: 'llm', answer: req.maxLength ? truncate(answer, req.maxLength) : answer };
}

/**
 * Answer order: EEO questions come from the stored profile value (never the LLM);
 * consent/accommodation prompts are skipped; then the answer bank; then an LLM draft.
 */
export async function answerQuestion(req: AnswerRequest, deps: AnswerDeps): Promise<AnswerResult> {
    const kind = classifyQuestion(req.question);

    if (kind.kind === 'manual') return { source: 'skip', answer: null, reason: kind.reason };

    if (kind.kind === 'eeo') {
        if (kind.field === 'otherDemographic') return { source: 'profile', answer: EEO_DECLINE, field: kind.field };
        const profile = await deps.loadProfile();
        const stored = profile?.[kind.field];
        const allowed: readonly string[] = EEO_FIELDS[kind.field];
        return { source: 'profile', answer: stored && allowed.includes(stored) ? stored : EEO_DECLINE, field: kind.field };
    }

    const hit = await deps.findBankAnswer(normalizeQuestion(req.question));
    if (hit) return { source: 'bank', answer: hit.answer, updatedAt: hit.updatedAt.toISOString() };

    const [profile, resumeText] = await Promise.all([deps.loadProfile(), deps.loadResumeText().catch(() => '')]);
    const messages = buildAnswerPrompt(req, { profile, resumeText, job: deps.job });
    const { content } = await deps.provider().complete(messages);
    return parseDraft(content, req);
}
