export interface ChatMessage {
    role: 'system' | 'user' | 'assistant';
    content: string;
}

export interface CompletionUsage {
    promptTokens: number;
    completionTokens: number;
}

export interface CompletionResult {
    content: string;
    usage?: CompletionUsage;
}

export interface LLMProvider {
    readonly name: string;
    complete(messages: ChatMessage[]): Promise<CompletionResult>;
}
