export const PROMPTS = {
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
};

export default PROMPTS;
