import { describe, it, expect } from 'vitest';
import { contentDisposition } from './content-disposition';

describe('contentDisposition', () => {
    it('passes an ordinary name through in both forms', () => {
        expect(contentDisposition('attachment', 'Resume 2026.pdf'))
            .toBe(`attachment; filename="Resume 2026.pdf"; filename*=UTF-8''Resume%202026.pdf`);
    });

    it('cannot be broken out of with quotes, semicolons, or CR/LF', () => {
        const header = contentDisposition('attachment', 'a".pdf"; x=1\r\nSet-Cookie: session=evil');
        expect(header).not.toMatch(/[\r\n]/);
        // The quoted ASCII value contains no stray quote, so it ends where it should.
        const quoted = header.match(/filename="([^"]*)"/)![1];
        expect(quoted).not.toMatch(/[";]/);
        expect(header.split('; ')).toHaveLength(3);
    });

    it('keeps non-ASCII names in filename* and falls back to ASCII in filename', () => {
        const header = contentDisposition('inline', 'Résumé – José.pdf');
        expect(header).toContain('filename="Resume  Jose.pdf"');
        expect(header).toContain(`filename*=UTF-8''R%C3%A9sum%C3%A9%20%E2%80%93%20Jos%C3%A9.pdf`);
    });

    it('strips path separators and falls back to a default for empty names', () => {
        expect(contentDisposition('attachment', '../../etc/passwd')).toContain('filename=".._.._etc_passwd"');
        expect(contentDisposition('attachment', '\r\n')).toContain('filename="download"');
    });
});
