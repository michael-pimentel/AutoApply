// Extract plain text from a base64-encoded PDF or DOCX resume

export async function extractResumeText(base64Content: string, filename: string): Promise<string> {
    const buffer = Buffer.from(base64Content, 'base64');
    const lower = filename.toLowerCase();

    if (lower.endsWith('.pdf')) {
        // pdf-parse v1.1.1 — simple function, no worker, works in Vercel serverless
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const pdfParse = require('pdf-parse');
        const data = await pdfParse(buffer);
        const text = data?.text?.trim() ?? '';
        if (!text) throw new Error('pdf-parse returned empty text — PDF may be image-only or encrypted');
        return text;
    }

    if (lower.endsWith('.docx')) {
        const mammoth = await import('mammoth');
        const result = await mammoth.extractRawText({ buffer });
        const text = result.value?.trim() ?? '';
        if (!text) throw new Error('mammoth returned empty text — DOCX may be corrupt');
        return text;
    }

    return buffer.toString('utf-8').trim();
}
