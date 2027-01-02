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

    // maxRetries is the OpenAI SDK's built-in backoff-and-retry for 429/5xx (it honors
    // a Retry-After header when the API sends one) -- a safety net for the on-click
    // scoring flow, which fires at most one request per user click and should never
    // come close to Groq's free-tier rate limit on its own.
    const client = new OpenAI({ apiKey: opts.apiKey, baseURL: opts.baseURL, maxRetries: 3 });

    return {
        name: opts.name,
        async complete(messages: ChatMessage[]): Promise<CompletionResult> {
            const response = await client.chat.completions.create({
                model: opts.model,
                messages,
                temperature: 0.2,
                // Reasoning models (NVIDIA nemotron) spend part of this thinking before they
                // answer; 2000 ran out mid-thought and returned no answer at all.
                max_tokens: 8000,
            });
            const content = response.choices[0]?.message?.content ?? '';
            const usage = response.usage
                ? { promptTokens: response.usage.prompt_tokens, completionTokens: response.usage.completion_tokens }
                : undefined;
            return { content, usage };
        },
    };
}
