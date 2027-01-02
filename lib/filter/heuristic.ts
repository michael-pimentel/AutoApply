// Free, deterministic, zero-network relevance pre-rank. Distinct from the LLM score
// (JobReview.score) -- this is JobReview.heuristicScore, purely a default sort order
// computed instantly for hundreds of jobs.

// A curated vocabulary, not generic NLP keyword extraction -- matching against a
// known list is deterministic, testable, and good enough for a default sort order.
const SKILL_VOCAB: string[] = [
    'python', 'javascript', 'typescript', 'react', 'react native', 'node.js', 'node',
    'go', 'golang', 'java', 'c++', 'c#', 'rust', 'swift', 'kotlin', 'ruby', 'php',
    'sql', 'postgresql', 'mysql', 'mongodb', 'redis', 'elasticsearch',
    'aws', 'gcp', 'azure', 'docker', 'kubernetes', 'terraform', 'linux',
    'git', 'ci/cd', 'graphql', 'grpc', 'rest api', 'kafka', 'spark',
    'machine learning', 'deep learning', 'pytorch', 'tensorflow', 'scikit-learn',
    'nlp', 'computer vision', 'llm', 'rag',
    'next.js', 'vue', 'angular', 'html', 'css', 'tailwind',
    'django', 'flask', 'fastapi', 'spring boot', 'express',
    'distributed systems', 'microservices', 'system design',
    'data structures', 'algorithms', 'oop', 'pandas', 'numpy',
];

// Title-only signal for "this is the kind of role I'm targeting" -- deliberately the
// same vocabulary flavor as the Stage 1 include patterns, since that's the target.
const TARGET_ROLE_TERMS: string[] = [
    'new grad', 'new graduate', 'entry level', 'entry-level', 'junior',
    'intern', 'internship', 'software engineer', 'swe',
    'machine learning', 'ml engineer', 'ai engineer', 'ai intern', 'ml intern',
];

const MAX_TITLE_SKILL_BONUS = 3; // skills matched in the title, capped before normalizing
const MAX_TARGET_TERM_BONUS = 2; // target-role terms matched in the title, capped

/** Whole words only: "go" is not in "good", "java" is not in "javascript". */
const WORD = new Map(SKILL_VOCAB.map(s => [s, new RegExp(`(?<![a-z0-9+#.])${s.replace(/[.+*?^$()[\]{}|\\]/g, '\\$&')}(?![a-z0-9+#])`, 'i')]));
const mentions = (text: string, skill: string) => (WORD.get(skill) ?? new RegExp(`\\b${skill.replace(/[.+*?^$()[\]{}|\\]/g, '\\$&')}\\b`, 'i')).test(text);

/** The known skills a posting names, split by whether your resume has them. */
export function compareSkills(resumeText: string, posting: string): { have: string[]; missing: string[] } {
    const asked = SKILL_VOCAB.filter(s => mentions(posting, s));
    return { have: asked.filter(s => mentions(resumeText, s)), missing: asked.filter(s => !mentions(resumeText, s)) };
}

/** Extracts which known skills appear in a resume. Compute once per resume, reuse across all jobs. */
export function extractResumeKeywords(resumeText: string): string[] {
    return SKILL_VOCAB.filter(skill => mentions(resumeText, skill));
}

export interface HeuristicJobInput {
    title: string;
    descriptionText: string | null;
}

/**
 * 0-100 heuristic score from resume-skill overlap (primary signal), weighted up for
 * skills that appear in the title specifically, and for target-role language in the
 * title (new grad / entry level / SWE / AI-ML intern).
 */
export function computeHeuristicScore(resumeKeywords: string[], job: HeuristicJobInput): number {
    const titleLower = job.title.toLowerCase();
    const description = job.descriptionText ?? '';

    let skillHits = 0;
    let titleSkillHits = 0;
    for (const kw of resumeKeywords) {
        const inTitle = mentions(job.title, kw);
        if (inTitle || mentions(description, kw)) skillHits++;
        if (inTitle) titleSkillHits++;
    }

    const skillCoverage = resumeKeywords.length > 0 ? skillHits / resumeKeywords.length : 0;
    const titleSkillBonus = Math.min(titleSkillHits, MAX_TITLE_SKILL_BONUS) / MAX_TITLE_SKILL_BONUS;

    const targetHits = TARGET_ROLE_TERMS.filter(t => titleLower.includes(t)).length;
    const targetBonus = Math.min(targetHits, MAX_TARGET_TERM_BONUS) / MAX_TARGET_TERM_BONUS;

    // Skill overlap is the primary signal (60%); title-skill-match and target-role
    // language each nudge it further (20% each), so a job can never score purely on
    // buzzword title matches with zero actual skill overlap.
    const raw = skillCoverage * 60 + titleSkillBonus * 20 + targetBonus * 20;
    return Math.round(Math.max(0, Math.min(100, raw)));
}
