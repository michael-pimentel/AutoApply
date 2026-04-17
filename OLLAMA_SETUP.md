# Local OLLAMA Setup Guide

To run AutoApply with a local LLM instead of OpenAI, follow these steps:

## 1. Install Ollama
Download and install from [ollama.com](https://ollama.com).

## 2. Pull a Model
Open your terminal and run a model (we recommend `llama3` for balancing speed and quality):
```bash
ollama run llama3
```
This will download the model (~4.7GB). Once it's running, you can test it by typing a prompt.

## 3. Configure AutoApply
Update your `.env` file to point to the local Ollama instance:

```env
# lib/llm/llm-client.ts should check for these
LLM_PROVIDER=ollama
OLLAMA_MODEL=llama3
OLLAMA_BASE_URL=http://localhost:11434
```

## 4. Verify Library Compatibility
AutoApply uses the `ollama` JS library. Ensure it's working by checking the logs when you run the **Resume Checker**. The `getLLMClient()` function in `lib/llm/llm-client.ts` is designed to switch providers based on your environment variables.

---

### Why use local Ollama?
- **Privacy**: Your resumes and job descriptions never leave your machine.
- **Cost**: 100% free to run, no API tokens needed.
- **Speed**: No network latency (if you have a good GPU).
