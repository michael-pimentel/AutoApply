import { describe, it, expect } from 'vitest';
import { extractResumeText } from './extract-resume-text';

/** A minimal one-page PDF drawing the given lines in Helvetica. */
function makePdf(lines: string[]): Buffer {
    const ops = lines.map((line, i) => `${i === 0 ? '72 720 Td' : '0 -16 Td'} (${line}) Tj`).join(' ');
    const stream = `BT /F1 12 Tf ${ops} ET`;
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];
    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [];
    objects.forEach((body, i) => {
        offsets.push(pdf.length);
        pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(pdf, 'latin1');
}

describe('extractResumeText', () => {
    it('extracts the text of a PDF', async () => {
        const pdf = makePdf(['Jane Doe - Software Engineer', 'Python TypeScript PostgreSQL']);
        const text = await extractResumeText(pdf.toString('base64'), 'Resume.PDF');
        expect(text).toContain('Jane Doe - Software Engineer');
        expect(text).toContain('Python TypeScript PostgreSQL');
    });

    it('rejects a PDF with no text layer', async () => {
        const pdf = makePdf([]);
        await expect(extractResumeText(pdf.toString('base64'), 'scan.pdf')).rejects.toThrow(/No text found/);
    });

    it('reads other files as UTF-8 text', async () => {
        const text = await extractResumeText(Buffer.from('  plain résumé  ').toString('base64'), 'resume.txt');
        expect(text).toBe('plain résumé');
    });
});
