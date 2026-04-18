// Extract plain text from a base64-encoded PDF or DOCX resume
// pdf-parse v2 API: new PDFParse({ data: buffer }).getText() → { text: string }

// pdf-parse → pdfjs-dist references browser globals that don't exist in Node/Vercel
if (typeof globalThis.DOMMatrix === 'undefined') {
    // @ts-expect-error — minimal stub so pdfjs-dist doesn't throw at import time
    globalThis.DOMMatrix = class DOMMatrix {
        constructor() {}
        static fromMatrix() { return new DOMMatrix(); }
    };
}

export async function extractResumeText(base64Content: string, filename: string): Promise<string> {
    const buffer = Buffer.from(base64Content, 'base64');
    const lower = filename.toLowerCase();

    if (lower.endsWith('.pdf')) {
        // pdf-parse v2 is CJS — require() is reliable, serverExternalPackages keeps it out of the bundle
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { PDFParse } = require('pdf-parse');
        const parser = new PDFParse({ data: buffer });
        const result = await parser.getText();
        await parser.destroy?.();
        const text = result?.text?.trim() ?? '';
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
