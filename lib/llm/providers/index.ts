import { createGroqProvider } from './groq';
import { createOpenAIProvider } from './openai';
import { createOllamaProvider } from './ollama';
import type { LLMProvider } from './types';

export type { ChatMessage, CompletionResult, CompletionUsage, LLMProvider } from './types';

const FACTORIES: Record<string, () => LLMProvider> = {
    groq: createGroqProvider,
    openai: createOpenAIProvider,
    ollama: createOllamaProvider,
};

/** Picks ONE provider based on LLM_PROVIDER (default "groq") -- a switch, not a fallback chain. */
export function getLLMProvider(): LLMProvider {
    const selected = (process.env.LLM_PROVIDER || 'groq').toLowerCase();
    const factory = FACTORIES[selected];
    if (!factory) {
        throw new Error(`Unknown LLM_PROVIDER "${selected}". Expected one of: ${Object.keys(FACTORIES).join(', ')}.`);
    }
    return factory();
}
