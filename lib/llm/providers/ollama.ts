import { Ollama } from 'ollama';
import type { ChatMessage, CompletionResult, LLMProvider } from './types';

export function createOllamaProvider(): LLMProvider {
    const host = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
    const model = process.env.OLLAMA_MODEL || 'llama3';
    const client = new Ollama({ host });

    return {
        name: 'ollama',
        async complete(messages: ChatMessage[]): Promise<CompletionResult> {
            const response = await client.chat({
                model,
                messages,
                options: { temperature: 0.2 },
            });
            const usage = (response.prompt_eval_count != null && response.eval_count != null)
                ? { promptTokens: response.prompt_eval_count, completionTokens: response.eval_count }
                : undefined;
            return { content: response.message.content, usage };
        },
    };
}
