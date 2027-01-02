import { getLLMProvider } from './providers';

/**
 * Prompt-in, text-out wrapper around the ONE provider chosen by LLM_PROVIDER. It never
 * falls back to a second company: prompts here contain your resume.
 */
export function getLLMClient() {
    return {
        async generate(prompt: string, systemPrompt?: string): Promise<string> {
            const { content } = await getLLMProvider().complete([
                ...(systemPrompt ? [{ role: 'system' as const, content: systemPrompt }] : []),
                { role: 'user' as const, content: prompt },
            ]);
            return content;
        },
    };
}
