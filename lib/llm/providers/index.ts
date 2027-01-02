import { createGroqProvider } from './groq';
import { createOpenAIProvider } from './openai';
import { createOllamaProvider } from './ollama';
import { createNvidiaProvider } from './nvidia';
import type { LLMProvider } from './types';

export type { ChatMessage, CompletionResult, CompletionUsage, LLMProvider } from './types';

const FACTORIES: Record<string, () => LLMProvider> = {
    groq: createGroqProvider,
    openai: createOpenAIProvider,
    ollama: createOllamaProvider,
    nvidia: createNvidiaProvider,
};

/**
 * LLM_PROVIDER when set; otherwise Groq in production and a local Ollama everywhere
 * else, so development never spends API quota by accident.
 */
export function selectedProviderName(env: NodeJS.ProcessEnv = process.env): string {
    return (env.LLM_PROVIDER || (env.NODE_ENV === 'production' ? 'groq' : 'ollama')).toLowerCase();
}

/** Picks ONE provider (see selectedProviderName) -- a switch, not a fallback chain. */
export function getLLMProvider(): LLMProvider {
    const selected = selectedProviderName();
    const factory = FACTORIES[selected];
    if (!factory) {
        throw new Error(`Unknown LLM_PROVIDER "${selected}". Expected one of: ${Object.keys(FACTORIES).join(', ')}.`);
    }
    return factory();
}
