import { getLLMProvider } from './providers';

export interface ResumeImprovement {
    section: string;
    issue: string;
    suggestion: string;
}

export interface ResumeAnalysis {
    fitScore: number;
    summary: string;
    strengths: string[];
    improvements: ResumeImprovement[];
    missingKeywords: string[];
}

export interface GeneralResumeSection {
    name: string;
    score: number;       // 0-100
    feedback: string;
    suggestion: string;
}

export interface GeneralResumeAnalysis {
    overallScore: number;
    summary: string;
    highlights: string[];           // what stands out positively
    sections: GeneralResumeSection[];
    missingSections: string[];      // standard sections not present
    quickWins: string[];            // small, high-impact changes
}

// ── Job-specific analysis ──────────────────────────────────────────────────────

const JOB_SYSTEM = `You are a senior software engineering recruiter and career coach specializing in tech internships.
Analyze the candidate's resume against the job description and give honest, specific, actionable feedback.
Respond ONLY with valid JSON — no markdown, no explanation outside the JSON.`;

function buildJobPrompt(resumeText: string, jobTitle: string, company: string, jobDescription: string): string {
    return `Resume:
---
${resumeText.slice(0, 6000)}
---

Job: ${jobTitle} at ${company}
---
${jobDescription.slice(0, 3000)}
---

Respond with this exact JSON structure:
{
  "fitScore": <integer 0-100, how well resume matches this specific role>,
  "summary": "<2-3 sentences: overall assessment of candidate fit for THIS role>",
  "strengths": [
    "<specific thing that looks strong FOR THIS ROLE>",
    "<another strength>"
  ],
  "improvements": [
    {
      "section": "<Resume section like 'Experience', 'Skills', 'Projects'>",
      "issue": "<what is weak, vague, or missing>",
      "suggestion": "<concrete, specific change to make — what to add/rewrite>"
    }
  ],
  "missingKeywords": ["<tech/skill mentioned in JD that is absent from resume>"]
}`;
}

function parseJSON<T>(raw: string): T {
    const cleaned = raw.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();
    try {
        return JSON.parse(cleaned) as T;
    } catch {
        const match = cleaned.match(/\{[\s\S]*\}/);
        if (match) return JSON.parse(match[0]) as T;
        throw new Error('Could not parse LLM response as JSON. Raw: ' + raw.slice(0, 300));
    }
}

export async function analyzeResumeForJob(
    resumeText: string,
    jobTitle: string,
    company: string,
    jobDescription: string
): Promise<ResumeAnalysis> {
    const { content: raw } = await getLLMProvider().complete([
        { role: 'system', content: JOB_SYSTEM },
        { role: 'user', content: buildJobPrompt(resumeText, jobTitle, company, jobDescription) },
    ]);
    return parseJSON<ResumeAnalysis>(raw);
}

// ── General resume analysis ────────────────────────────────────────────────────

const GENERAL_SYSTEM = `You are a senior software engineering recruiter and career coach specializing in tech internship hiring.
Evaluate this resume on its own merits — not against any specific job.
Be specific, honest, and actionable. Respond ONLY with valid JSON.`;

function buildGeneralPrompt(resumeText: string): string {
    return `Resume:
---
${resumeText.slice(0, 7000)}
---

Evaluate this resume for a SWE internship candidate and respond with this exact JSON:
{
  "overallScore": <integer 0-100>,
  "summary": "<2-3 sentence overall assessment — be direct and honest>",
  "highlights": [
    "<something genuinely impressive or well-done>",
    "<another highlight>"
  ],
  "sections": [
    {
      "name": "<section name e.g. Education, Experience, Projects, Skills>",
      "score": <0-100>,
      "feedback": "<what's good or bad about this section>",
      "suggestion": "<one concrete improvement>"
    }
  ],
  "missingSections": ["<standard resume section that is absent, e.g. 'Summary', 'Projects', 'Skills'>"],
  "quickWins": [
    "<small high-impact change e.g. 'Add quantified metrics to each bullet point'>",
    "<another quick win>"
  ]
}`;
}

export async function analyzeResumeGeneral(resumeText: string): Promise<GeneralResumeAnalysis> {
    const { content: raw } = await getLLMProvider().complete([
        { role: 'system', content: GENERAL_SYSTEM },
        { role: 'user', content: buildGeneralPrompt(resumeText) },
    ]);
    return parseJSON<GeneralResumeAnalysis>(raw);
}
