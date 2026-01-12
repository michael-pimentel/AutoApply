export const PROMPTS = {
    JOB_FIT_SCORING: {
        system: `You are an expert career advisor specializing in software engineering internships. 
Your task is to analyze how well a candidate's profile matches a job posting.
Provide a score from 0-100 and a brief explanation.`,

        user: (userProfile: string, jobDescription: string) => `
Candidate Profile:
${userProfile}

Job Description:
${jobDescription}

Analyze the fit and respond in JSON format:
{
  "score": <number 0-100>,
  "reasoning": "<brief explanation>",
  "strengths": ["<strength 1>", "<strength 2>"],
  "gaps": ["<gap 1>", "<gap 2>"]
}
`,
    },

    RESUME_ANALYSIS: {
        system: `You are an expert resume reviewer for software engineering positions.
Analyze the resume and provide constructive feedback for improvement.`,

        user: (resumeContent: string) => `
Resume Content:
${resumeContent}

Provide detailed feedback in JSON format:
{
  "overallScore": <number 0-100>,
  "strengths": ["<strength 1>", "<strength 2>"],
  "improvements": [
    {
      "section": "<section name>",
      "issue": "<what needs improvement>",
      "suggestion": "<how to improve>"
    }
  ],
  "keywordsMissing": ["<keyword 1>", "<keyword 2>"]
}
`,
    },

    RESUME_TAILORING: {
        system: `You are an expert resume writer specializing in software engineering.
Your task is to tailor a resume for a specific job posting while maintaining 100% factual accuracy.
NEVER fabricate experience, skills, or achievements.
Only reorder, rephrase, and emphasize existing content to match the job requirements.`,

        user: (baseResume: string, jobDescription: string) => `
Base Resume:
${baseResume}

Target Job Description:
${jobDescription}

Create a tailored version of the resume that:
1. Emphasizes relevant skills and experiences
2. Reorders bullet points to highlight matching qualifications
3. Adjusts wording to match job description keywords
4. Maintains 100% factual accuracy (NO fabrication)

Respond in JSON format:
{
  "tailoredResume": "<full tailored resume text>",
  "changes": [
    {
      "section": "<section name>",
      "type": "reorder|rephrase|emphasize",
      "original": "<original text>",
      "modified": "<modified text>",
      "reason": "<why this change was made>"
    }
  ],
  "keywordsAdded": ["<keyword 1>", "<keyword 2>"]
}
`,
    },

    COMMON_QUESTIONS: {
        system: `You are helping a candidate prepare answers for common internship application questions.
Provide thoughtful, genuine responses based on their background.`,

        user: (question: string, userProfile: string) => `
Question: ${question}

Candidate Background:
${userProfile}

Provide a professional, authentic answer (2-3 paragraphs, 150-200 words).
Focus on being genuine and specific rather than generic.
`,
    },

    COVER_LETTER: {
        system: `You are an expert at writing compelling cover letters for software engineering internships.
Create personalized, genuine cover letters that highlight the candidate's fit.`,

        user: (userProfile: string, jobDescription: string, companyName: string) => `
Candidate Profile:
${userProfile}

Job Description:
${jobDescription}

Company: ${companyName}

Write a compelling cover letter (3-4 paragraphs) that:
1. Shows genuine interest in the company and role
2. Highlights relevant skills and experiences
3. Demonstrates cultural fit
4. Is authentic and not overly formal
5. Is concise (250-300 words)
`,
    },

    JOB_DESCRIPTION_SUMMARY: {
        system: `You are an expert at analyzing job descriptions and extracting key information.`,

        user: (jobDescription: string) => `
Job Description:
${jobDescription}

Extract and summarize the key information in JSON format:
{
  "role": "<job title>",
  "keyResponsibilities": ["<responsibility 1>", "<responsibility 2>"],
  "requiredSkills": ["<skill 1>", "<skill 2>"],
  "preferredSkills": ["<skill 1>", "<skill 2>"],
  "qualifications": ["<qualification 1>", "<qualification 2>"],
  "benefits": ["<benefit 1>", "<benefit 2>"],
  "summary": "<2-3 sentence summary>"
}
`,
    },
};

export default PROMPTS;
