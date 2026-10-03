/**
 * A Content-Disposition header value for a user-supplied filename (e.g. an uploaded
 * resume). The name is untrusted: a quote, CR/LF, or semicolon in it must not be able
 * to break out of the header. Emits a plain-ASCII `filename` for old clients plus the
 * RFC 5987 `filename*` form, so non-ASCII names still come through intact.
 */
export function contentDisposition(type: 'inline' | 'attachment', filename: string): string {
    const name = filename
        .replace(/[\u0000-\u001f\u007f]/g, '') // control characters, including CR/LF
        .replace(/[/\\]/g, '_')                 // no path separators
        .trim()
        .slice(0, 200) || 'download';

    const ascii = name
        .normalize('NFKD')
        .replace(/[^\x20-\x7e]/g, '')           // drop non-ASCII (accents fall back to the base letter)
        .replace(/["\\;%]/g, '_')
        .trim() || 'download';

    const encoded = encodeURIComponent(name).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

    return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
