import { createOpenAICompatibleProvider } from './openai-compatible';
import type { LLMProvider } from './types';

/** NVIDIA's hosted API (build.nvidia.com) -- OpenAI-compatible, free developer tier. */
export function createNvidiaProvider(): LLMProvider {
    return createOpenAICompatibleProvider({
        name: 'nvidia',
        apiKey: process.env.NVIDIA_API_KEY,
        baseURL: 'https://integrate.api.nvidia.com/v1',
        model: process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    });
}
