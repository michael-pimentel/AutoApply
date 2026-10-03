// Extract plain text from a base64-encoded PDF or DOCX resume.
//
// PDFs go through unpdf: a serverless build of pdf.js with no worker thread and no
// browser globals (DOMMatrix etc.), which is what broke pdf-parse on Vercel.

export async function extractResumeText(base64Content: string, filename: string): Promise<string> {
    const buffer = Buffer.from(base64Content, 'base64');
    const lower = filename.toLowerCase();

    if (lower.endsWith('.pdf')) {
        const { extractText, getDocumentProxy } = await import('unpdf');
        const pdf = await getDocumentProxy(new Uint8Array(buffer));
        const { text } = await extractText(pdf, { mergePages: true });
        const trimmed = text.trim();
        if (!trimmed) throw new Error('No text found in the PDF — it may be image-only (scanned) or encrypted');
        return trimmed;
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
