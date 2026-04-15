import OpenAI from 'openai';

// Groq is OpenAI-compatible — reuse the openai package with a different base URL
const groq = new OpenAI({
    apiKey: process.env.GROQ_API_KEY,
    baseURL: 'https://api.groq.com/openai/v1',
});

const MODEL = 'llama-3.3-70b-versatile';

export async function groqChat(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    opts: { temperature?: number; maxTokens?: number } = {}
): Promise<string> {
    if (!process.env.GROQ_API_KEY) {
        throw new Error('GROQ_API_KEY is not set in .env');
    }
    try {
        const response = await groq.chat.completions.create({
            model: MODEL,
            messages,
            temperature: opts.temperature ?? 0.3,
            max_tokens: opts.maxTokens ?? 2000,
        });
        const content = response.choices[0]?.message?.content;
        if (!content) throw new Error('Groq returned an empty response');
        return content;
    } catch (error: unknown) {
        // Re-throw with a cleaner message that includes Groq's error detail
        const msg = error instanceof Error ? error.message : String(error);
        throw new Error(`Groq API error (${MODEL}): ${msg}`);
    }
}
