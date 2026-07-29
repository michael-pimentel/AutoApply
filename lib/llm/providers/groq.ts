import { createOpenAICompatibleProvider } from './openai-compatible';
import type { LLMProvider } from './types';

export function createGroqProvider(): LLMProvider {
    return createOpenAICompatibleProvider({
        name: 'groq',
        apiKey: process.env.GROQ_API_KEY,
        baseURL: 'https://api.groq.com/openai/v1',
        model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    });
}
