import { describe, it, expect } from 'vitest';
import { selectedProviderName } from './index';

describe('selectedProviderName', () => {
    it('defaults to Ollama outside production and Groq in production', () => {
        expect(selectedProviderName({ NODE_ENV: 'development' } as NodeJS.ProcessEnv)).toBe('ollama');
        expect(selectedProviderName({ NODE_ENV: 'test' } as NodeJS.ProcessEnv)).toBe('ollama');
        expect(selectedProviderName({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toBe('groq');
    });

    it('lets LLM_PROVIDER override the default either way', () => {
        expect(selectedProviderName({ NODE_ENV: 'production', LLM_PROVIDER: 'ollama' } as NodeJS.ProcessEnv)).toBe('ollama');
        expect(selectedProviderName({ NODE_ENV: 'development', LLM_PROVIDER: 'Groq' } as NodeJS.ProcessEnv)).toBe('groq');
    });
});
