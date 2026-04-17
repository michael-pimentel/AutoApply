import { Ollama } from 'ollama';
import OpenAI from 'openai';

export type LLMProvider = 'ollama' | 'openai' | 'groq';

export interface LLMConfig {
    provider: LLMProvider;
    model: string;
    temperature?: number;
    maxTokens?: number;
}

export class LLMClient {
    private ollamaClient: Ollama | null = null;
    private openaiClient: OpenAI | null = null;
    private groqClient: OpenAI | null = null;
    private config: LLMConfig;

    constructor(config?: Partial<LLMConfig>) {
        // Priority: Groq (free) > Ollama (local) > OpenAI (paid)
        let defaultProvider: LLMProvider = 'openai';
        if (process.env.GROQ_API_KEY) defaultProvider = 'groq';
        if (process.env.OLLAMA_BASE_URL) defaultProvider = 'ollama';

        this.config = {
            provider: defaultProvider,
            model: process.env.OLLAMA_MODEL || 'llama-3.3-70b-versatile',
            temperature: 0.7,
            maxTokens: 2000,
            ...config,
        };

        this.initializeClients();
    }

    private initializeClients() {
        // Groq — uses OpenAI-compatible SDK, free tier
        if (process.env.GROQ_API_KEY) {
            this.groqClient = new OpenAI({
                apiKey: process.env.GROQ_API_KEY,
                baseURL: 'https://api.groq.com/openai/v1',
            });
        }

        // Ollama — local, privacy-first
        if (process.env.OLLAMA_BASE_URL) {
            try {
                this.ollamaClient = new Ollama({
                    host: process.env.OLLAMA_BASE_URL,
                });
            } catch (error) {
                console.warn('Failed to initialize Ollama client:', error);
            }
        }

        // OpenAI — paid fallback
        if (process.env.OPENAI_API_KEY) {
            this.openaiClient = new OpenAI({
                apiKey: process.env.OPENAI_API_KEY,
            });
        }
    }

    async chat(messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>): Promise<string> {
        // Try Ollama first if it's the selected provider
        if (this.config.provider === 'ollama' && this.ollamaClient) {
            try {
                const response = await this.ollamaClient.chat({
                    model: this.config.model,
                    messages: messages,
                    options: {
                        temperature: this.config.temperature,
                        num_predict: this.config.maxTokens,
                    },
                });
                return response.message.content;
            } catch (error) {
                console.error('Ollama request failed, falling back:', error);
            }
        }

        // Try Groq (free, fast)
        if (this.groqClient) {
            try {
                const response = await this.groqClient.chat.completions.create({
                    model: 'llama-3.3-70b-versatile',
                    messages: messages,
                    temperature: this.config.temperature,
                    max_tokens: this.config.maxTokens,
                });
                return response.choices[0]?.message?.content || '';
            } catch (error) {
                console.error('Groq request failed, falling back:', error);
            }
        }

        // Fallback to OpenAI
        if (this.openaiClient) {
            try {
                const response = await this.openaiClient.chat.completions.create({
                    model: 'gpt-4o-mini',
                    messages: messages,
                    temperature: this.config.temperature,
                    max_tokens: this.config.maxTokens,
                });
                return response.choices[0]?.message?.content || '';
            } catch (error) {
                console.error('OpenAI request failed:', error);
                throw new Error('All LLM providers failed');
            }
        }

        throw new Error('No LLM provider available. Set GROQ_API_KEY, OLLAMA_BASE_URL, or OPENAI_API_KEY.');
    }

    async generate(prompt: string, systemPrompt?: string): Promise<string> {
        const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];

        if (systemPrompt) {
            messages.push({ role: 'system', content: systemPrompt });
        }

        messages.push({ role: 'user', content: prompt });

        return this.chat(messages);
    }

    isAvailable(): boolean {
        return this.groqClient !== null || this.ollamaClient !== null || this.openaiClient !== null;
    }

    getProvider(): LLMProvider | null {
        if (this.config.provider === 'ollama' && this.ollamaClient) return 'ollama';
        if (this.groqClient) return 'groq';
        if (this.openaiClient) return 'openai';
        return null;
    }
}

// Singleton instance
let llmClient: LLMClient | null = null;

export function getLLMClient(): LLMClient {
    if (!llmClient) {
        llmClient = new LLMClient();
    }
    return llmClient;
}

export default LLMClient;
