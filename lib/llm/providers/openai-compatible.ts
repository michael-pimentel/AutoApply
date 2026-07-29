import OpenAI from 'openai';
import type { ChatMessage, CompletionResult, LLMProvider } from './types';

/**
 * Groq and OpenAI are both OpenAI-compatible chat/completions APIs -- Groq is just
 * the same client pointed at a different base URL. One implementation, two factories.
 */
export function createOpenAICompatibleProvider(opts: {
    name: string;
    apiKey: string | undefined;
    baseURL?: string;
    model: string;
}): LLMProvider {
    if (!opts.apiKey) {
        throw new Error(`${opts.name.toUpperCase()}_API_KEY is not set in .env`);
    }

    const client = new OpenAI({ apiKey: opts.apiKey, baseURL: opts.baseURL });

    return {
        name: opts.name,
        async complete(messages: ChatMessage[]): Promise<CompletionResult> {
            const response = await client.chat.completions.create({
                model: opts.model,
                messages,
                temperature: 0.2,
                max_tokens: 2000,
            });
            const content = response.choices[0]?.message?.content ?? '';
            const usage = response.usage
                ? { promptTokens: response.usage.prompt_tokens, completionTokens: response.usage.completion_tokens }
                : undefined;
            return { content, usage };
        },
    };
}
