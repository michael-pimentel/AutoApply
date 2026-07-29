import { createOpenAICompatibleProvider } from './openai-compatible';
import type { LLMProvider } from './types';

export function createOpenAIProvider(): LLMProvider {
    return createOpenAICompatibleProvider({
        name: 'openai',
        apiKey: process.env.OPENAI_API_KEY,
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    });
}
