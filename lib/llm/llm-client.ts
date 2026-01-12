import { Ollama } from 'ollama';
import OpenAI from 'openai';

export type LLMProvider = 'ollama' | 'openai';

export interface LLMConfig {
    provider: LLMProvider;
    model: string;
    temperature?: number;
    maxTokens?: number;
}

export class LLMClient {
    private ollamaClient: Ollama | null = null;
    private openaiClient: OpenAI | null = null;
    private config: LLMConfig;

    constructor(config?: Partial<LLMConfig>) {
        this.config = {
            provider: (process.env.OLLAMA_BASE_URL ? 'ollama' : 'openai') as LLMProvider,
            model: process.env.OLLAMA_MODEL || 'llama3',
            temperature: 0.7,
            maxTokens: 2000,
            ...config,
        };

        this.initializeClients();
    }

    private initializeClients() {
        // Initialize Ollama client
        if (process.env.OLLAMA_BASE_URL) {
            try {
                this.ollamaClient = new Ollama({
                    host: process.env.OLLAMA_BASE_URL,
                });
            } catch (error) {
                console.warn('Failed to initialize Ollama client:', error);
            }
        }

        // Initialize OpenAI client as fallback
        if (process.env.OPENAI_API_KEY) {
            this.openaiClient = new OpenAI({
                apiKey: process.env.OPENAI_API_KEY,
            });
        }
    }

    async chat(messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>): Promise<string> {
        // Try Ollama first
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
                console.error('Ollama request failed:', error);
                // Fall through to OpenAI
            }
        }

        // Fallback to OpenAI
        if (this.openaiClient) {
            try {
                const response = await this.openaiClient.chat.completions.create({
                    model: this.config.model === 'llama3' ? 'gpt-4o-mini' : this.config.model,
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

        throw new Error('No LLM provider available. Please configure Ollama or OpenAI.');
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
        return this.ollamaClient !== null || this.openaiClient !== null;
    }

    getProvider(): LLMProvider | null {
        if (this.config.provider === 'ollama' && this.ollamaClient) return 'ollama';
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
