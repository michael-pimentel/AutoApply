import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { getLLMClient } from '@/lib/llm/llm-client';

export async function POST(request: NextRequest) {
    const session = await getSession();
    if (!session) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { jobDescription, resumeText } = await request.json();

        if (!jobDescription || !resumeText) {
            return NextResponse.json({ error: 'Missing data' }, { status: 400 });
        }

        const llm = getLLMClient();

        // Simple prompt for the checker
        const prompt = `
        Act as an ATS Resume Screen. Compare the Resume against the Job Description.
        
        Job Description:
        ${jobDescription.substring(0, 5000)}

        Resume:
        ${resumeText.substring(0, 5000)}

        Output JSON only:
        {
            "score": number (0-100),
            "missingKeywords": ["string", "string"],
            "suggestions": ["string", "string"]
        }
        `;

        const response = await llm.generate(prompt);

        let result = {};
        try {
            const jsonMatch = response.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                result = JSON.parse(jsonMatch[0]);
            } else {
                result = JSON.parse(response);
            }
        } catch (e) {
            console.error('Failed to parse LLM response', e);
            result = { score: 0, missingKeywords: [], suggestions: ["Failed to parse analysis"] };
        }

        return NextResponse.json(result);

    } catch (error) {
        console.error('Check error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
